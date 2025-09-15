import { NextRequest, NextResponse } from "next/server";
import axios from "axios";
import { Decimal } from 'decimal.js';

// Initialize ATA cache
const ataCache: Map<string, boolean> = new Map();

// Add detailed logging for all Axios requests and responses
axios.interceptors.request.use(request => {
  console.log(`[AXIOS][Request] ${request.method?.toUpperCase()} ${request.url}`, request.data);
  return request;
});
axios.interceptors.response.use(
  response => {
    // Commented out successful logs for specific endpoints to reduce clutter
    if (!(response.config.url?.includes('/api/twap/events') ||
          response.config.url?.includes('/api/twap/bots')) ||
        response.status !== 200) {
      console.log(`[AXIOS][Response] ${response.config.url} status ${response.status}`, response.data);
    }
    return response;
  },
  error => {
    const url = error.config?.url || "unknown";
    console.error(`[AXIOS][Error] ${url}`, error.response?.data || error.message);
    return Promise.reject(error);
  }
);
import { getOrderDB, getSubscriptionDB, initializeDatabase, OrderRecord } from "@/lib/database";
import fs from "fs";
import { getTwapBotDB } from "@/lib/database";
import path from "path";
import { Connection, clusterApiUrl, Transaction, VersionedTransaction, VersionedMessage, SystemProgram, PublicKey } from "@solana/web3.js";
import { loadTradeWalletKeypair } from "@/lib/utils";
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddress, createTransferInstruction, createAssociatedTokenAccountInstruction } from "@solana/spl-token";

const LOG_FILE_PATH = path.join(process.cwd(), "logs/execute-order-route.log");
try {
  fs.mkdirSync(path.dirname(LOG_FILE_PATH), { recursive: true });
} catch {}

const origLog = console.log;
const origError = console.error;

console.log = (...args: unknown[]) => {
  origLog(...args);
  try {
    fs.appendFileSync(
      LOG_FILE_PATH,
      `[LOG ${new Date().toISOString()}] ${args
        .map(arg => (typeof arg === "string" ? arg : JSON.stringify(arg)))
        .join(" ")}\n`
    );
  } catch {}
};

console.error = (...args: unknown[]) => {
  origError(...args);
  try {
    fs.appendFileSync(
      LOG_FILE_PATH,
      `[ERROR ${new Date().toISOString()}] ${args
        .map(arg => (typeof arg === "string" ? arg : JSON.stringify(arg)))
        .join(" ")}\n`
    );
  } catch {}
};

const JUPITER_API_URL = "https://quote-api.jup.ag/v6";

// Server wallet and connection for executing transactions
const tradeKeypair = loadTradeWalletKeypair();
console.log(`[order-executor] Loaded trade wallet publicKey: ${tradeKeypair.publicKey.toBase58()}`);
// Increase max listeners to avoid warnings
process.setMaxListeners(20);

// Increase max listeners to avoid warnings
process.setMaxListeners(20);

// Increase max listeners to avoid warnings
process.setMaxListeners(20);

const connection = new Connection(process.env.SOLANA_RPC_URL || clusterApiUrl("mainnet-beta"), "confirmed");

/**
 * Auto-fund the trade wallet by transferring SOL from user deposits or platform funds
 */
async function autoFundTradeWallet(requiredSOL: number, userPublicKey: string): Promise<{ success: boolean; message?: string; error?: string }> {
  console.log(`[auto-fund] Attempting to auto-fund trade wallet with ${requiredSOL.toFixed(6)} SOL for user: ${userPublicKey}`);

  try {
    // Strategy 1: Use SOL from pending user deposits for this user
    const db = getOrderDB();
    const userDeposits = await db.getUserDeposits(userPublicKey);

    // Find SOL deposits that can be used for funding
    const solDeposits = userDeposits.filter(deposit =>
      deposit.input_token === 'SOL' &&
      deposit.execution_state === 'ready' &&
      deposit.amount >= requiredSOL
    );

    if (solDeposits.length > 0) {
      console.log(`[auto-fund] Found ${solDeposits.length} SOL deposits for funding`);

      // Use the first suitable deposit
      const fundingDeposit = solDeposits[0];
      const amountToUse = Math.min(fundingDeposit.amount, requiredSOL + 0.01); // Add small buffer

      console.log(`[auto-fund] Using ${amountToUse.toFixed(6)} SOL from deposit ${fundingDeposit.id}`);

      // Update the deposit amount (reduce it by the funding amount)
      await db.updateOrder(fundingDeposit.id!, {
        amount: fundingDeposit.amount - amountToUse,
        details: JSON.stringify({
          ...JSON.parse(fundingDeposit.details || '{}'),
          autoFundingUsed: amountToUse,
          autoFundingTimestamp: new Date().toISOString()
        })
      });

      return {
        success: true,
        message: `Auto-funded ${amountToUse.toFixed(6)} SOL from user deposit ${fundingDeposit.id}`
      };
    }

    // Strategy 2: Use accumulated platform fees or reserve funds
    const platformBalance = await connection.getBalance(tradeKeypair.publicKey);
    const currentPlatformSOL = platformBalance / 1e9;

    if (currentPlatformSOL >= requiredSOL) {
      console.log(`[auto-fund] Platform wallet has sufficient balance, no funding needed`);
      return {
        success: true,
        message: `Platform wallet already has ${currentPlatformSOL.toFixed(6)} SOL, no funding needed`
      };
    }

    // Strategy 3: Create a funding transaction from available user balance
    // This would require additional wallet management and is more complex
    console.log(`[auto-fund] No suitable funding sources found`);

    return {
      success: false,
      error: `No funding sources available. Need ${requiredSOL.toFixed(6)} SOL but no suitable user deposits or platform reserves found.`
    };
  } catch (error) {
    console.error('[auto-fund] Error in autoFundTradeWallet:', error);
    return {
      success: false,
      error: `Auto-funding failed: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}

/**
 * Processes an order after the deposit transaction has been executed.
 * Reads the original order parameters from the deposit record, then
 * executes the trade slices on the server using the trade wallet.
 */

export async function processOrderFromDeposit(depositRecordId: number): Promise<{ success: boolean; tradeResults?: Array<{ transactionId: number; txSignature: string; price: number; executedAmount: number }>; error?: string }> {
  console.log(`[order-executor] processOrderFromDeposit start: depositRecordId=${depositRecordId}, at ${new Date().toISOString()}`);
  const db = getOrderDB();
  console.log(`[order-executor] Retrieving deposit record for ID: ${depositRecordId}`);
  const deposit = await db.getOrderById(depositRecordId);
  console.log(`[order-executor] Deposit record retrieved:`, deposit);
  if (!deposit) {
    return { success: false, error: "Deposit record not found" };
  }

  // Helper function to check execution state
  const checkExecutionState = async (): Promise<boolean> => {
    const currentOrder = await db.getOrderById(depositRecordId);
    if (!currentOrder) {
      console.log(`[order-executor] Order ${depositRecordId} not found during execution state check`);
      return false;
    }
    console.log(`[order-executor] Current execution state: ${currentOrder.execution_state}`);
    return currentOrder.execution_state === "executing";
  };
  let params: DepositParams;
  try {
    console.log(`[order-executor] Raw deposit.details:`, deposit.details);
    params = JSON.parse(deposit.details || "{}") as DepositParams;
    console.log(`[order-executor] Parsed order parameters:`, params);
  } catch {
    return { success: false, error: "Invalid deposit record details" };
  }
  const {
      tradingSource,
      pumpAction,
      pumpUrl,
      orderType,
      inputToken,
      outputToken,
      amount,
      denominatedInSol,
      intervals,
      durationMinutes,
      dailyAllocation,
      publicKey
  } = params;
  const botId = params.botId;

  // Safe/narrowed params for type-sound operations
  const durationMin = typeof durationMinutes === 'number' && durationMinutes > 0 ? durationMinutes : 1;
  const safeOutputToken = outputToken ?? '';

  const results: Array<{ transactionId: number; txSignature: string; price: number; executedAmount: number }> = [];

  try {
    console.log(`[order-executor] Starting server-side execution for tradingSource=${tradingSource}, orderType=${orderType}, inputToken=${inputToken}, outputToken=${outputToken}, amount=${amount}, publicKey=${publicKey}`);

    // Check subscription status - if subscribed, skip all balance checks
    let isSubscribed = false;
    try {
      if (deposit.public_key) {
        const { getSubscriptionDB } = await import("@/lib/database");
        const subDB = getSubscriptionDB();
        isSubscribed = await subDB.hasActiveSubscription(deposit.public_key);
        console.log(`[order-executor] User subscription status: ${isSubscribed ? 'ACTIVE' : 'INACTIVE'} for ${deposit.public_key}`);
      }
    } catch (subError) {
      console.warn(`[order-executor] Could not check subscription status: ${subError}`);
    }

    if (isSubscribed) {
      console.log(`[order-executor] User has active subscription - bypassing all SOL balance checks and proceeding with execution`);
    } else {
      // Pre-check: Ensure trade wallet has sufficient SOL for network fees with auto-funding (only for non-subscribers)
      try {
        const balance = await connection.getBalance(tradeKeypair.publicKey);
        const balanceSOL = balance / 1e9;
        console.log(`[order-executor] Trade wallet balance: ${balanceSOL.toFixed(6)} SOL`);

        const ABSOLUTE_MIN_SOL = 0.002; // Reduced minimum to 0.002 SOL for basic operations
        const PREFERRED_MIN_SOL = 0.005; // Preferred minimum for smooth operations

        if (balanceSOL < ABSOLUTE_MIN_SOL) {
          console.log(`[order-executor] SOL balance (${balanceSOL.toFixed(6)}) below absolute minimum (${ABSOLUTE_MIN_SOL}), attempting auto-funding...`);

          const fundingResult = await autoFundTradeWallet(PREFERRED_MIN_SOL - balanceSOL + 0.002, deposit.public_key || '');

          if (fundingResult.success) {
            console.log(`[order-executor] Auto-funding successful: ${fundingResult.message}`);

            // Re-check balance after funding
            const newBalance = await connection.getBalance(tradeKeypair.publicKey);
            const newBalanceSOL = newBalance / 1e9;
            console.log(`[order-executor] Trade wallet balance after auto-funding: ${newBalanceSOL.toFixed(6)} SOL`);

            if (newBalanceSOL < ABSOLUTE_MIN_SOL) {
              return {
                success: false,
                error: `Auto-funding failed to provide sufficient SOL. Current balance: ${newBalanceSOL.toFixed(6)} SOL. Need at least ${ABSOLUTE_MIN_SOL} SOL.`
              };
            }
          } else {
            console.warn(`[order-executor] Auto-funding failed: ${fundingResult.error}`);
            // Don't fail immediately - try to proceed with current balance if above absolute minimum
            if (balanceSOL >= ABSOLUTE_MIN_SOL) {
              console.log(`[order-executor] Proceeding with current balance (${balanceSOL.toFixed(6)} SOL) as it meets absolute minimum`);
            } else {
              return {
                success: false,
                error: `Insufficient SOL balance for network fees. Trade wallet has ${balanceSOL.toFixed(6)} SOL but needs at least ${ABSOLUTE_MIN_SOL} SOL. Auto-funding failed: ${fundingResult.error}`
              };
            }
          }
        } else if (balanceSOL < PREFERRED_MIN_SOL) {
          console.log(`[order-executor] SOL balance (${balanceSOL.toFixed(6)} SOL) is adequate for execution but below preferred minimum (${PREFERRED_MIN_SOL} SOL)`);

          // Try to auto-fund but don't fail if it doesn't work
          const fundingResult = await autoFundTradeWallet(PREFERRED_MIN_SOL - balanceSOL + 0.002, deposit.public_key || '');
          if (fundingResult.success) {
            console.log(`[order-executor] Auto-funding successful: ${fundingResult.message}`);
          } else {
            console.log(`[order-executor] Auto-funding not available, proceeding with current balance: ${balanceSOL.toFixed(6)} SOL`);
          }
        }
      } catch (balanceError) {
        console.error('[order-executor] Error checking trade wallet balance:', balanceError);
        return {
          success: false,
          error: `Failed to check trade wallet balance. Please ensure the Solana network is accessible.`
        };
      }
    }

    // Unified server-side execution
    if (tradingSource === "jupiter" && orderType === "instant") {
      const tokenInfo = getTokenInfo(inputToken);
      if (!inputToken || !safeOutputToken) {
        return { success: false, error: "Missing token symbols for Jupiter execution" };
      }
      const priceResult = await getMarketPrice(inputToken, safeOutputToken);
      const quote = await getJupiterQuote(
        inputToken,
        safeOutputToken,
        Math.floor(Number(amount) * 10 ** tokenInfo.decimals)
      );
      const swap = await prepareSwapTransaction(quote, tradeKeypair.publicKey.toBase58());
      // Sign and send with server wallet
      const signature = await signAndSendTransaction(swap.swapTransaction);
      const rec = await recordOrder(
        {
          order_type: "instant",
          input_token: inputToken,
          output_token: outputToken,
          amount: Number(amount),
          executed_amount: quote.outAmountDecimal,
          price: priceResult.price,
          status: "success",
          details: `Server executed swap (${signature})`,
          public_key: publicKey,
          tx_id: signature
        },
        true
      );
      results.push({ transactionId: rec.id!, txSignature: signature, price: priceResult.price, executedAmount: quote.outAmountDecimal });
      if (botId) {
        console.log(`[order-executor] Updating bot ${botId} executed quantity by ${quote.outAmountDecimal}`);
        await getTwapBotDB().updateExecutedQuantity(botId, quote.outAmountDecimal);
      }
    } else if (tradingSource === "jupiter" && orderType === "twap") {
      // Server-side Jupiter TWAP execution
      // Auto-scaling logic: if intervals and duration not provided and denominatedInSol=true
      let effectiveIntervals: number;
      let effectiveDuration: number;
      if (intervals === undefined && durationMinutes === undefined && denominatedInSol) {
        // default duration: 24 hours
        effectiveDuration = 1440; // minutes
        // determine intervals based on SOL value
        const solValue = amount; // Since denominatedInSol=true
        const valueTiers = [
          { max: 0.01, intervals: 4 },    // < 0.01 SOL: 4 intervals
          { max: 0.1, intervals: 8 },     // < 0.1 SOL: 8 intervals
          { max: 1, intervals: 16 },      // < 1 SOL: 16 intervals
          { max: Infinity, intervals: 24 } // >=1 SOL: 24 intervals
        ];
        const tier = valueTiers.find(t => solValue < t.max)!;
        effectiveIntervals = tier.intervals;
        // scale intervals by dailyAllocation if provided
        if (dailyAllocation !== undefined) {
          const allocationRatio = Math.min(solValue / dailyAllocation, 1);
          const scaledIntervals = Math.ceil(effectiveIntervals * allocationRatio);
          effectiveIntervals = Math.max(scaledIntervals, 1);
        }
      } else {
        effectiveDuration = durationMinutes ?? 5;
        effectiveIntervals = Math.max(intervals ?? 4, 1);
      }
      // ensure at least 1 interval
      effectiveIntervals = Math.max(effectiveIntervals, 1);
      const amountPerInterval = amount / effectiveIntervals;
      const intervalMs = (effectiveDuration * 60 * 1000) / effectiveIntervals;
      
      for (let i = 0; i < effectiveIntervals; i++) {
        try {
          const tokenInfo = getTokenInfo(inputToken);
          const priceResult = await getMarketPrice(inputToken, safeOutputToken);
          const quote = await getJupiterQuote(
            inputToken,
            safeOutputToken,
            Math.floor(amountPerInterval * 10 ** tokenInfo.decimals)
          );
          const swap = await prepareSwapTransaction(quote, tradeKeypair.publicKey.toBase58());
          const signature = await signAndSendTransaction(swap.swapTransaction);
          const rec = await recordOrder(
            {
              order_type: "twap",
              input_token: inputToken,
              output_token: outputToken,
              amount: amountPerInterval,
              executed_amount: quote.outAmountDecimal,
              price: priceResult.price,
              status: "success",
              details: `Server executed TWAP interval ${i + 1}/${intervals} (${signature})`,
              public_key: publicKey,
              tx_id: signature
            },
            true
          );
          results.push({ transactionId: rec.id!, txSignature: signature, price: priceResult.price, executedAmount: quote.outAmountDecimal });
          
          // Skip sleep after final interval
          if (i < effectiveIntervals - 1) {
            await sleep(intervalMs);
          }
        } catch {
          // ignore interval errors
        } finally {
          // Clean up event listeners to prevent memory leaks
          process.removeAllListeners('status');
          process.removeAllListeners('executed');
        }
      }
    } else if (tradingSource === "jupiter" && orderType === "vwap") {
      // Server-side Jupiter VWAP execution (even slices)
      const amountPerInterval = amount / (intervals ?? 1);
      const intervalMs = ((durationMinutes ?? 1) * 60 * 1000) / (intervals ?? 1);
      for (let i = 0; i < (intervals ?? 0); i++) {
        try {
          const tokenInfo = getTokenInfo(inputToken);
          const priceResult = await getMarketPrice(inputToken, safeOutputToken);
          const quote = await getJupiterQuote(
            inputToken,
            safeOutputToken,
            Math.floor(amountPerInterval * 10 ** tokenInfo.decimals)
          );
          const swap = await prepareSwapTransaction(quote, tradeKeypair.publicKey.toBase58());
          const signature = await signAndSendTransaction(swap.swapTransaction);
          const rec = await recordOrder(
            {
              order_type: "vwap",
              input_token: inputToken,
              output_token: outputToken,
              amount: amountPerInterval,
              executed_amount: quote.outAmountDecimal,
              price: priceResult.price,
              status: "success",
              details: `Server executed VWAP slice ${i + 1}/${intervals} (${signature})`,
              public_key: publicKey,
              tx_id: signature
            },
            true
          );
          results.push({ transactionId: rec.id!, txSignature: signature, price: priceResult.price, executedAmount: quote.outAmountDecimal });
        } catch {
          // ignore slice errors
        } finally {
          // Clean up event listeners to prevent memory leaks
          process.removeAllListeners('status');
          process.removeAllListeners('executed');
        }
        await sleep(intervalMs);
      }
    } else if (tradingSource === "pumpfun") {
      // Server-side PumpFun execution
      const match = (pumpUrl ?? "").match(/\/?coin\/([^\/]+)/);
      const tokenAddress = match?.[1];
      // Reject obvious invalid placeholders like SOL; Pump.fun expects a token mint
      const invalidMints = new Set(["SOL", "So11111111111111111111111111111111111111112", "", undefined as unknown as string]);
      if (!tokenAddress || invalidMints.has(tokenAddress)) {
        console.error(`[order-executor] Invalid Pump.fun mint in pumpUrl=${pumpUrl}; extracted='${tokenAddress}'`);
        return { success: false, error: "Invalid Pump.fun URL or mint (must be a token address, not SOL)" };
      }
      // Helper for PumpFun trade slice
      async function pumpSlice(sliceAmount: number, idx?: number): Promise<number> {
        console.log(`[order-executor] pumpSlice invoked: sliceAmount=${sliceAmount}, idx=${idx}, pumpAction=${pumpAction}, denominatedInSol=${denominatedInSol}`);
        
        // Validate required parameters with proper type checking
        if (!pumpAction || typeof pumpAction !== 'string') {
          throw new Error("Missing or invalid pumpAction parameter");
        }
        if (!tokenAddress || typeof tokenAddress !== 'string') {
          throw new Error("Missing or invalid tokenAddress parameter");
        }
        if (typeof sliceAmount !== "number" || sliceAmount <= 0) {
          throw new Error("Invalid sliceAmount: must be a positive number");
        }
        if (typeof denominatedInSol !== 'boolean') {
          throw new Error("Invalid denominatedInSol: must be a boolean value");
        }
        
        // Skip small trades below minimum threshold
        const MIN_TRADE_AMOUNT = 0.001;
        if (sliceAmount < MIN_TRADE_AMOUNT) {
          console.warn(`Skipping small trade (${sliceAmount}) below minimum threshold (${MIN_TRADE_AMOUNT})`);
          return sliceAmount; // Return amount to be carried over
        }
        
        try {
          // Check subscription status - if subscribed, skip all balance checks
          let isSubscribed = false;
          try {
            if (publicKey) {
              const { getSubscriptionDB } = await import("@/lib/database");
              const subDB = getSubscriptionDB();
              isSubscribed = await subDB.hasActiveSubscription(publicKey);
              console.log(`[pumpSlice] User subscription status: ${isSubscribed ? 'ACTIVE' : 'INACTIVE'} for ${publicKey}`);
            }
          } catch (subError) {
            console.warn(`[pumpSlice] Could not check subscription status: ${subError}`);
          }

          if (isSubscribed) {
            console.log(`[pumpSlice] User has active subscription - bypassing all SOL balance checks and proceeding with trade`);
          } else {
            // Preflight SOL balance for fees and potential ATA creation with auto-funding (only for non-subscribers)
            const lamports = await connection.getBalance(tradeKeypair.publicKey);
            const sol = lamports / 1_000_000_000;
            const ABSOLUTE_MIN_SOL = 0.002; // Reduced minimum for basic operations
            const PREFERRED_MIN_SOL = 0.0035; // Preferred minimum for PumpFun transactions

            console.log(`[pumpSlice] Current SOL balance: ${sol.toFixed(6)} SOL`);

            if (sol < ABSOLUTE_MIN_SOL) {
              console.log(`[pumpSlice] SOL balance (${sol.toFixed(6)}) below absolute minimum (${ABSOLUTE_MIN_SOL}), attempting auto-funding...`);

              const fundingResult = await autoFundTradeWallet(PREFERRED_MIN_SOL - sol + 0.002, publicKey);

              if (fundingResult.success) {
                console.log(`[pumpSlice] Auto-funding successful: ${fundingResult.message}`);

                // Re-check balance after funding
                const newLamports = await connection.getBalance(tradeKeypair.publicKey);
                const newSol = newLamports / 1_000_000_000;
                console.log(`[pumpSlice] SOL balance after auto-funding: ${newSol.toFixed(6)} SOL`);

                if (newSol < ABSOLUTE_MIN_SOL) {
                  throw new Error(`Auto-funding failed to provide sufficient SOL. Current balance: ${newSol.toFixed(6)} SOL. Need at least ${ABSOLUTE_MIN_SOL} SOL.`);
                }
              } else {
                console.warn(`[pumpSlice] Auto-funding failed: ${fundingResult.error}`);
                // Don't fail immediately - try to proceed if we have the absolute minimum
                if (sol >= ABSOLUTE_MIN_SOL) {
                  console.log(`[pumpSlice] Proceeding with current balance (${sol.toFixed(6)} SOL) as it meets absolute minimum`);
                } else {
                  throw new Error(`Insufficient SOL for fees: have ${sol.toFixed(6)} SOL, need at least ${ABSOLUTE_MIN_SOL} SOL. Auto-funding failed: ${fundingResult.error}`);
                }
              }
            } else if (sol < PREFERRED_MIN_SOL) {
              console.log(`[pumpSlice] SOL balance (${sol.toFixed(6)} SOL) is adequate but below preferred minimum (${PREFERRED_MIN_SOL} SOL)`);

              // Try to auto-fund but don't fail if it doesn't work
              const fundingResult = await autoFundTradeWallet(PREFERRED_MIN_SOL - sol + 0.002, publicKey);
              if (fundingResult.success) {
                console.log(`[pumpSlice] Auto-funding successful: ${fundingResult.message}`);
              } else {
                console.log(`[pumpSlice] Auto-funding not available, proceeding with current balance: ${sol.toFixed(6)} SOL`);
              }
            }
          }
          // Format parameters according to API docs
          const payload = {
            publicKey: tradeKeypair.publicKey.toBase58(),
            action: pumpAction,
            mint: tokenAddress,
            amount: sliceAmount.toString(), // Keep amount as string
            denominatedInSol: denominatedInSol ?? false, // Send as boolean
            slippage: 1,
            priorityFee: 0,
            pool: "auto"
          };
          
          // Log full payload for debugging
          console.log(`[order-executor] pumpSlice request payload:`, JSON.stringify(payload, null, 2));
          
          const swapRes = await axios.post(
            "https://pumpportal.fun/api/trade-local",
            payload,
            { responseType: "arraybuffer" }
          );
          console.log(`[order-executor] pumpSlice response status: ${swapRes.status}, data length: ${(swapRes.data as ArrayBuffer).byteLength}`);
          const rawTx = Buffer.from(swapRes.data as ArrayBuffer).toString("base64");
          console.log(`[order-executor] pumpSlice raw Tx Base64 length: ${rawTx.length}`);
          const signature = await signAndSendTransaction(rawTx);
          console.log(`[order-executor] pumpSlice obtained signature: ${signature}`);
          const details = idx != null
            ? `PumpFun ${orderType.toUpperCase()} interval ${idx + 1}/${intervals} (${signature})`
            : `Server executed PumpFun swap (${signature})`;
          const rec = await recordOrder(
            {
              order_type: orderType,
              input_token: tokenAddress,
              output_token: "",
              amount: sliceAmount,
              executed_amount: 0,
              price: 0,
              status: "success",
              details,
              public_key: publicKey,
              tx_id: signature
            },
            true
          );
          results.push({ transactionId: rec.id!, txSignature: signature, price: 0, executedAmount: sliceAmount });
          
          // Update bot executed quantity
          if (botId) {
            console.log(`[order-executor] Updating bot ${botId} executed quantity by ${sliceAmount}`);
            await getTwapBotDB().updateExecutedQuantity(botId, sliceAmount);
          }
        return 0; // Success, no carry over needed
      } catch (error) {
        let errorMessage = "Unknown error";
        let responseData = "";
        
        if (axios.isAxiosError(error)) {
          // Log full error details for debugging
          console.error(`[order-executor] pumpSlice API error:`, {
            url: error.config?.url,
            method: error.config?.method,
            data: error.config?.data,
            headers: error.config?.headers,
            response: error.response ? {
              status: error.response.status,
              headers: error.response.headers,
              data: error.response.data
            } : undefined
          });

          // Convert arraybuffer to string if needed
          if (error.response) {
            // Convert arraybuffer to string if needed
            if (error.response.data instanceof ArrayBuffer) {
              const decoder = new TextDecoder("utf-8");
              responseData = decoder.decode(error.response.data);
            } else {
              responseData = JSON.stringify(error.response.data);
            }
            
            // Include headers in error message
            const headers = JSON.stringify(error.response.headers);
            errorMessage = `API Error ${error.response.status}: ${responseData}\nHeaders: ${headers}`;
            
            // Handle SOL parameter errors
            if (responseData.includes("Invalid SOL parameter")) {
              errorMessage += "\nSOL parameter error detected";
            }
          } else {
            errorMessage = `Request failed: ${error.message}`;
          }
        } else if (error instanceof Error) {
          errorMessage = error.message;
        }
        
        console.error(`[order-executor] pumpSlice error: ${errorMessage}`);
        // Add full response logging as requested
        if (axios.isAxiosError(error)) {
          console.error("API Response:", error.response?.data?.toString() || responseData);
        } else {
          console.error("API Response:", responseData);
        }
        
        // Handle 400 errors for small amounts
        if (errorMessage.includes("400") && sliceAmount < 0.001) {
          console.warn("API rejects small trades - implementing aggregation");
          return sliceAmount; // Return amount to be carried over
        }
        // Normalize insufficient funds signals and pause bot
        if (errorMessage.includes("insufficient lamports") || errorMessage.toLowerCase().includes("insufficient sol") || errorMessage.includes("Insufficient SOL for fees")) {
          errorMessage = "Insufficient SOL for network fees on trade wallet";
          try {
            if (botId) {
              console.warn(`[order-executor] Pausing bot ${botId} due to insufficient SOL`);
              await getTwapBotDB().updateBotStatus(botId, 'paused');
            }
          } catch (e) {
            console.error('[order-executor] Failed to pause bot after insufficient SOL:', e);
          }
        }
        
        throw new Error(errorMessage);
      }
    }
      if (orderType === "instant") {
        try {
          await pumpSlice(amount);
        } catch (err: unknown) {
          const errorMessage = err instanceof Error ? err.message : String(err);
          const stackTrace = err instanceof Error ? err.stack : '';
          console.error(`[order-executor] Error in processOrderFromDeposit: ${errorMessage}`, stackTrace);
          return { success: false, error: errorMessage };
        } finally {
          // Clean up event listeners to prevent memory leaks
          process.removeAllListeners('status');
          process.removeAllListeners('executed');
        }
      } else if (orderType === "twap") {
          // Auto-scaling logic for TWAP when intervals and duration undefined and denominatedInSol=true
          let effectiveIntervals: number;
          let effectiveDuration: number;
          if (intervals === undefined && durationMinutes === undefined && denominatedInSol) {
              // default duration: 24 hours
              effectiveDuration = 1440; // minutes
              // determine intervals based on SOL value
              const solValue = amount; // Since denominatedInSol=true
              const valueTiers = [
                  { max: 0.01, intervals: 4 },
                  { max: 0.1, intervals: 8 },
                  { max: 1, intervals: 16 },
                  { max: Infinity, intervals: 24 }
              ];
              const tier = valueTiers.find(t => solValue < t.max)!;
              effectiveIntervals = tier.intervals;
              // scale intervals by dailyAllocation if provided
              if (dailyAllocation !== undefined) {
                  const allocationRatio = Math.min(solValue / dailyAllocation, 1);
                  const scaledIntervals = Math.ceil(effectiveIntervals * allocationRatio);
                  effectiveIntervals = Math.max(scaledIntervals, 1);
              }
          } else {
              effectiveDuration = durationMinutes ?? 5;
              effectiveIntervals = Math.max(intervals ?? 4, 1);
          }
          // ensure at least 1 interval
          effectiveIntervals = Math.max(effectiveIntervals, 1);
          const amountPerInterval = amount / effectiveIntervals;
          const intervalMs = (effectiveDuration * 60 * 1000) / effectiveIntervals;
        
        let carryOver = 0;
        // Initialize remaining amount for tracking
        let remainingAmount = deposit.amount;
        
        for (let i = 0; i < effectiveIntervals; i++) {
          // Check execution state before each interval
          if (!(await checkExecutionState())) {
            console.log(`[order-executor] Execution paused/stopped at interval ${i}/${effectiveIntervals}`);
            return { success: false, error: "Execution paused or stopped" };
          }
          
          const amountToTrade = amountPerInterval + carryOver;
          carryOver = 0;
          
          try {
            console.log(`[order-executor] Executing TWAP interval ${i + 1}/${effectiveIntervals}, amount: ${amountToTrade}`);
            // Log amounts for debugging quantity mismatches
            console.log(`[order-executor] Amount tracking: Deposit=${deposit.amount}, Slice=${amountToTrade}, Remaining=${remainingAmount}`);
            
            const carryOverAmount = await pumpSlice(amountToTrade, i);
            if (carryOverAmount > 0) {
              carryOver = carryOverAmount;
              console.log(`Carrying over ${carryOver} to next interval`);
            }
            
            // Update remaining amount after execution
            remainingAmount = deposit.amount - (i + 1) * amountPerInterval;
            console.log(`[order-executor] After interval ${i+1}: Remaining=${remainingAmount}`);
          } catch (error) {
            console.error(`[order-executor] Error in TWAP interval ${i + 1}:`, error);
            // On 400 error for small amounts, carry over the amount
            if (error instanceof Error && error.message.includes("400") && amountToTrade < 0.001) {
              carryOver = amountToTrade;
              console.log(`API rejected small trade - carrying over ${carryOver}`);
            }
          }
          
          // Check execution state before sleep
          if (!(await checkExecutionState())) {
            console.log(`[order-executor] Execution paused/stopped after interval ${i}/${effectiveIntervals}`);
            return { success: false, error: "Execution paused or stopped" };
          }
          
          // Skip sleep after final interval
          if (i < effectiveIntervals - 1) {
            console.log(`[order-executor] Sleeping for ${intervalMs}ms before next interval`);
            await sleep(intervalMs);
          }
        }
      } else if (orderType === "vwap") {
        const start = Date.now();
        const end = start + durationMin * 60 * 1000;
        let carryOver = 0;
        while (Date.now() < end) {
          // Check execution state before each VWAP iteration
          if (!(await checkExecutionState())) {
            console.log(`[order-executor] VWAP execution paused/stopped`);
            return { success: false, error: "Execution paused or stopped" };
          }
          
          const elapsed = Date.now() - start;
          const dynAmount = Math.min((amount * elapsed) / (durationMin * 60 * 1000), amount) + carryOver;
          carryOver = 0;
          
          if (dynAmount < 0.0001) {
            await sleep(1000);
            continue;
          }
          try {
            console.log(`[order-executor] Executing VWAP slice, amount: ${dynAmount}`);
            const carryOverAmount = await pumpSlice(dynAmount);
            if (carryOverAmount > 0) {
              carryOver = carryOverAmount;
            }
          } catch (error) {
            console.error(`[order-executor] Error in VWAP slice:`, error);
            // On 400 error for small amounts, carry over the amount
            if (error instanceof Error && error.message.includes("400") && dynAmount < 0.001) {
              carryOver = dynAmount;
            }
          }
          await sleep(5000);
        }
        
        // Process any remaining carryOver
        if (carryOver > 0) {
          try {
            console.log(`[order-executor] Executing final VWAP carryover: ${carryOver}`);
            await pumpSlice(carryOver);
          } catch (error) {
            console.error(`[order-executor] Error executing carryover:`, error);
          }
        }
      } else {
        return { success: false, error: "Invalid PumpFun order type" };
      }
    } else {
      return { success: false, error: "Unsupported tradingSource or orderType in server execution" };
    }
    // Validate total executed amount
    const expectedTotal = new Decimal(deposit.amount);
    const executedTotal = results.reduce((sum, r) => sum.plus(new Decimal(r.executedAmount)), new Decimal(0));

    // Check if any trades were executed
    if (executedTotal.equals(0)) {
      // Check if this was due to insufficient SOL for fees
      try {
        const balance = await connection.getBalance(tradeKeypair.publicKey);
        const balanceSOL = balance / 1e9;
        if (balanceSOL < 0.005) { // Need at least 0.005 SOL for network fees
          throw new Error(`Insufficient SOL balance for network fees. Trade wallet has ${balanceSOL.toFixed(6)} SOL but needs at least 0.005 SOL. Please fund the trade wallet: ${tradeKeypair.publicKey.toBase58()}`);
        }
      } catch (balanceError) {
        console.error('[order-executor] Error checking trade wallet balance:', balanceError);
      }

      // If not a balance issue, provide a generic error
      throw new Error(`No trades were executed. This may be due to network issues, insufficient liquidity, or other trading conditions. Expected to execute ${expectedTotal} tokens but executed 0.`);
    }

    // Validate total amount including fees doesn't exceed expected by >0.0001 SOL (but only if trades were executed)
    const MAX_ALLOWED_DISCREPANCY = new Decimal(0.0001);
    if (executedTotal.sub(expectedTotal).abs().gt(MAX_ALLOWED_DISCREPANCY)) {
      console.warn(`[order-executor] Quantity discrepancy: Expected ${expectedTotal}, Executed ${executedTotal}, Difference: ${executedTotal.sub(expectedTotal).abs()}`);
      // For now, just log the warning but don't fail the transaction if the difference is reasonable
      if (executedTotal.sub(expectedTotal).abs().gt(new Decimal(0.001))) {
        throw new Error(`Significant quantity mismatch: Expected ${expectedTotal}, Executed ${executedTotal}. Difference exceeds 0.001 tokens.`);
      }
    }
    
    // Additional validation: ensure no hidden fee multipliers
    if (results.some(r => r.executedAmount > deposit.amount)) {
      throw new Error("Hidden fee multiplier detected: executed amount exceeds deposit amount");
    }

    return { success: true, tradeResults: results };
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const stackTrace = err instanceof Error ? err.stack : '';
    console.error(`[order-executor] Error in processOrderFromDeposit: ${errorMessage}`, stackTrace);
    return { success: false, error: errorMessage };
  }
}

/**
 * Signs a base64 raw transaction with server trade wallet and sends it on-chain.
 * @param rawTx Base64-encoded transaction string
 * @returns Transaction signature (hash)
 */
export async function signAndSendTransaction(rawTx: string): Promise<string> {
  console.log("[order-executor] signAndSendTransaction input length:", rawTx.length);
  const buffer = Buffer.from(rawTx, "base64");
  console.log(`[order-executor] signAndSendTransaction invoked; rawTx length=${rawTx.length}`);
  console.log(`[order-executor] signAndSendTransaction called (rawTx length=${rawTx.length})`);
  console.log(`[order-executor] signAndSendTransaction called with rawTx length=${rawTx.length}`);
  // Instrument for PumpFun: dump message header and account keys
  try {
    const msg = VersionedMessage.deserialize(buffer);
    console.log(`[order-executor][PumpFun Debug] header:`, msg.header);
    console.log(`[order-executor][PumpFun Debug] accountKeys:`, msg.staticAccountKeys);
  } catch {}
  // Try to deserialize as versioned transaction first
  let txToSend;
  try {
    txToSend = VersionedTransaction.deserialize(buffer);
  } catch {
    // Legacy transaction fallback
    txToSend = Transaction.from(buffer);
  }

  // Ensure trade wallet is included as signer in VersionedTransaction
  if (!(txToSend instanceof Transaction)) {
    const vt = txToSend as VersionedTransaction;
    const header = vt.message.header;
    const keys = vt.message.staticAccountKeys;
    if (!keys.some(k => k.equals(tradeKeypair.publicKey))) {
      keys.splice(header.numRequiredSignatures, 0, tradeKeypair.publicKey);
      header.numRequiredSignatures++;
    }
  }

  // Sign with server wallet
  if (txToSend instanceof Transaction) {
    txToSend.sign(tradeKeypair);
  } else {
    txToSend.sign([tradeKeypair]);
  }

  const serialized = txToSend.serialize();
  const txid = await connection.sendRawTransaction(serialized);
  await connection.confirmTransaction(txid);
  return txid;
}

const TOKENS = {
  SOL: { mint: "So11111111111111111111111111111111111111112", decimals: 9 },
  USDC: { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 },
  USDT: { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", decimals: 6 },
  RAY: { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", decimals: 6 },
};
function getTokenInfo(token: string): { mint: string; decimals: number } {
  return (TOKENS as Record<string, { mint: string; decimals: number }>)[token] || { mint: token, decimals: 6 };
}

// TypeScript interfaces
interface OrderData {
  execution_state?: 'ready' | 'executing' | 'paused' | 'stopped' | 'completed';
  remaining_amount?: number;
  timestamp?: string;
  order_type?: string;
  input_token?: string;
  output_token?: string;
  token_name?: string;
  amount?: string | number;
  executed_amount?: string | number;
  price?: string | number;
  tx_id?: string;
  status?: string;
  details?: string;
  public_key?: string;
}

interface JupiterQuote {
  outAmount: number;
  inAmount: number;
  outAmountDecimal: number;
  inAmountDecimal: number;
  [key: string]: unknown;
}

interface SwapResult {
  swapTransaction: string;
  needsSigning: boolean;
}

interface ExecutionResult {
  transactionId?: number;
  interval?: number;
  amount: number;
  price: number;
  executedAmount: number;
  swapTransaction?: string;
  needsSigning?: boolean;
  status: string;
  error?: string;
  remaining?: number;
  _log?: string;
  _status?: string;
}

interface SubscriptionDetails {
  id?: number;
  status: string;
  expires_at?: string;
  payment_amount?: number;
  payment_token?: string;
  created_at?: string;
}

interface DepositParams {
 tradingSource: string;
 pumpAction?: string;
 pumpUrl?: string;
 orderType: "instant" | "twap" | "vwap";
 inputToken: string;
 outputToken?: string;
 amount: number;
 denominatedInSol?: boolean;
 intervals?: number;
 durationMinutes?: number;
 dailyAllocation?: number; // Optional daily allocation for TWAP auto-scaling
 publicKey: string;
 botId?: number;
}

async function ensureDatabaseInitialized() {
  try {
    await initializeDatabase();
  } catch (error) {
    console.error('[DATABASE] Failed to initialize:', error);
  }
}

function log(message: string, level: string = 'info') {
  const timestamp = new Date().toISOString();
  const logEntry = `[${timestamp}] [${level.toUpperCase()}] ${message}`;
  console.log(logEntry);
}

function getErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function checkSubscription(publicKey: string): Promise<{
  hasAccess: boolean;
  message: string;
  subscription?: SubscriptionDetails | null;
}> {
  try {
    const subscriptionDB = getSubscriptionDB();
    const hasActive = await subscriptionDB.hasActiveSubscription(publicKey);
    if (hasActive) {
      const subscription = await subscriptionDB.getSubscriptionByPublicKey(publicKey);
      return {
        hasAccess: true,
        message: 'Subscription is active',
        subscription
      };
    }
    const subscription = await subscriptionDB.getSubscriptionByPublicKey(publicKey);
    if (!subscription) {
      return {
        hasAccess: false,
        message: 'No subscription found. Please subscribe to access trading features (1 USDC/month).'
      };
    }
    const now = new Date();
    const expiresAt = subscription.expires_at ? new Date(subscription.expires_at) : null;
    const isExpired = expiresAt && expiresAt < now;
    if (isExpired) {
      return {
        hasAccess: false,
        message: 'Your subscription has expired. Please renew to continue trading.',
        subscription
      };
    }
    return {
      hasAccess: false,
      message: subscription.status === 'pending' 
        ? 'Your subscription payment is still pending confirmation.'
        : 'Your subscription is inactive. Please subscribe to access trading features.',
      subscription
    };
  } catch (error) {
    console.error('[SUBSCRIPTION] Error checking subscription:', error);
    return {
      hasAccess: false,
      message: 'Unable to verify subscription status. Please try again.'
    };
  }
}

function logResponse<T>(response: T, status: number = 200) {
  log(`Returning response: ${JSON.stringify(response)}`);
  return NextResponse.json(response, { status });
}

async function recordOrder(orderData: OrderData, success: boolean = true) {
  try {
    const db = getOrderDB();
    const record: OrderRecord = {
      execution_state: orderData.execution_state ?? "ready",
      remaining_amount: Number(orderData.amount) - (Number(orderData.executed_amount) || 0),
      order_type: orderData.order_type || "unknown",
      input_token: orderData.input_token || "",
      output_token: orderData.output_token || "",
      token_name: orderData.token_name || "",
      amount: Number(orderData.amount) || 0,
      executed_amount: Number(orderData.executed_amount) || 0,
      price: Number(orderData.price) || 0,
      tx_id: orderData.tx_id || undefined,
      status: orderData.status || (success ? "success" : "failed"),
      details: orderData.details || "",
      public_key: orderData.public_key || undefined
    };
    const result = await db.createOrder(record);
    log(`Recorded ${success ? 'successful' : 'failed'} order: ${record.order_type} ${record.amount} ${record.input_token}->${record.output_token} (ID: ${result.id})`);
    return result;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    log(`Failed to record order: ${errorMessage}`, 'error');
    throw error;
  }
}

const sleep = (ms: number) => {
  log(`Sleeping for ${ms}ms`);
  return new Promise(resolve => setTimeout(resolve, ms));
};

async function getMarketPrice(inputToken: string, outputToken: string, maxRetries = 5, initialDelay = 1000): Promise<{ price: number; timestamp: string }> {
  let retries = 0;
  let delay = initialDelay;

  while (retries < maxRetries) {
    try {
      const inputInfo = getTokenInfo(inputToken);
      const outputInfo = getTokenInfo(outputToken);
      const amount = 1 * 10 ** inputInfo.decimals;
      const url = `${JUPITER_API_URL}/quote?inputMint=${inputInfo.mint}&outputMint=${outputInfo.mint}&amount=${amount}&slippageBps=50`;

      log(`Fetching price (attempt ${retries + 1}/${maxRetries}): ${inputToken} → ${outputToken}`);

      const { data } = await axios.get(url);

      if (!data || !data.outAmount) {
        throw new Error("Invalid response from Jupiter API");
      }

      const price = data.outAmount / (10 ** outputInfo.decimals);
      log(`Price obtained: 1 ${inputToken} = ${price} ${outputToken}`);

      return {
        price,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      retries++;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      if (retries >= maxRetries) {
        log(`Failed to fetch price after ${maxRetries} attempts: ${errorMessage}`, 'error');
        throw (error instanceof Error ? error : new Error(errorMessage));
      }

      log(`Attempt ${retries} failed. Retrying in ${delay}ms...`, 'warn');
      await sleep(delay);

      delay = Math.min(delay * 2 + Math.random() * 500, 10000);
    }
  }

  // Should be unreachable; throw to satisfy type checker
  throw new Error("Failed to fetch market price");
}

async function getJupiterQuote(inputToken: string, outputToken: string, amount: number): Promise<JupiterQuote> {
  try {
    const inputInfo = getTokenInfo(inputToken);
    const outputInfo = getTokenInfo(outputToken);
    const url = `${JUPITER_API_URL}/quote?inputMint=${inputInfo.mint}&outputMint=${outputInfo.mint}&amount=${amount}&slippageBps=50`;
    log(`Fetching quote: ${amount/10**inputInfo.decimals} ${inputToken} → ${outputToken}`);
    const { data } = await axios.get(url);
    
    if (!data) {
      throw new Error("No data returned from Jupiter");
    }
    
    const result = {
      ...data,
      outAmountDecimal: data.outAmount / (10 ** outputInfo.decimals),
      inAmountDecimal: data.inAmount / (10 ** inputInfo.decimals)
    };
    
    log(`Quote obtained: ${result.inAmountDecimal} ${inputToken} → ${result.outAmountDecimal} ${outputToken}`);
    return result;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    log(`Failed to get quote: ${errorMessage}`, 'error');
    throw error;
  }
}

async function prepareSwapTransaction(quote: JupiterQuote, publicKey: string): Promise<SwapResult> {
  try {
    log("Preparing swap transaction...");
    const { data } = await axios.post(
      `${JUPITER_API_URL}/swap`,
      {
        quoteResponse: quote,
        userPublicKey: publicKey,
        wrapAndUnwrapSol: true,
        asLegacyTransaction: true,
      }
    );
    
    if (!data?.swapTransaction) {
      throw new Error("Invalid swap transaction response from Jupiter");
    }

    log(`Swap preparation successful`);
    return {
      swapTransaction: data.swapTransaction,
      needsSigning: true
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    log(`Swap preparation failed: ${errorMessage}`, 'error');
    throw error;
  }
}

export async function executeOrder(request: NextRequest) {
  console.log("[order-executor] executeOrder called", { url: request.url });
    console.log(`[order-executor] executeOrder start: ${new Date().toISOString()}`);
    console.log(`[order-executor] executeOrder request payload will be parsed next`);
  console.log(`[order-executor] executeOrder start: ${new Date().toISOString()}`);
  await ensureDatabaseInitialized();
  
  try {
    const body = await request.json();
    console.log(`[order-executor] executeOrder body:`, body);
    log(`Order request received: ${JSON.stringify(body)}`);
    const { tradingSource = "jupiter", pumpAction, pumpUrl, orderType, inputToken, outputToken, amount, denominatedInSol = false, intervals, durationMinutes, dailyAllocation, publicKey } = body;
    
    if (!publicKey) {
      throw new Error("No wallet connected");
    }

    log(`Checking subscription status for wallet: ${publicKey}`);
    const subscriptionCheck = await checkSubscription(publicKey);
    
    if (!subscriptionCheck.hasAccess) {
      log(`Trading blocked - ${subscriptionCheck.message}`, 'warn');
      
      await recordOrder({
        order_type: orderType || 'unknown',
        input_token: inputToken || '',
        output_token: outputToken || '',
        amount: amount || 0,
        executed_amount: 0,
        price: 0,
        status: 'blocked',
        details: `Trading blocked: ${subscriptionCheck.message}`,
        public_key: publicKey
      }, false);

      return logResponse({
        success: false,
        error: "Subscription required",
        message: subscriptionCheck.message,
        requiresSubscription: true,
        subscription: subscriptionCheck.subscription
      }, 403);
    }
    
    log(`Subscription verified - proceeding with trade`, 'info');
    
    // Generate deposit transaction to trade wallet (SOL or SPL based on denominatedInSol/tradingSource)
    const depositTx = new Transaction();
    let depositUnits: number;
    // Deposit SOL only when buying on PumpFun or native SOL
    if ((tradingSource === 'pumpfun' && denominatedInSol) || inputToken === 'SOL' || denominatedInSol) {
      // SOL deposit: use 9 decimals
      depositUnits = Math.floor(Number(amount) * 10 ** 9);
      depositTx.add(
        SystemProgram.transfer({
          fromPubkey: new PublicKey(publicKey),
          toPubkey: tradeKeypair.publicKey,
          lamports: depositUnits
        })
      );
    } else {
      // Determine mint and decimals for SPL token deposit
      let mintKey: PublicKey;
      let decimals: number;
      if (tradingSource === 'pumpfun') {
        const match = pumpUrl.match(/\/coin\/([^\/]+)/);
        if (!match) {
          throw new Error("Invalid PumpFun URL for deposit");
        }
        mintKey = new PublicKey(match[1]);
        ({ decimals } = getTokenInfo(match[1]));
      } else {
        const tokenInfo = getTokenInfo(inputToken);
        mintKey = new PublicKey(tokenInfo.mint);
        decimals = tokenInfo.decimals;
      }
      depositUnits = Math.floor(Number(amount) * 10 ** decimals);
      const sourceATA = await getAssociatedTokenAddress(mintKey, new PublicKey(publicKey));
      const destATA = await getAssociatedTokenAddress(mintKey, tradeKeypair.publicKey);
      
      // Check if ATA exists before creating
      let ataExists = false;
      const cacheKey = `${mintKey.toBase58()}-${tradeKeypair.publicKey.toBase58()}`;
      try {
        ataExists = ataCache.get(cacheKey) || false;
        
        if (!ataExists) {
          const ataAccount = await connection.getAccountInfo(destATA);
          ataExists = ataAccount !== null;
          ataCache.set(cacheKey, ataExists);
        }
        console.log(`[EXECUTOR] ATA exists: ${ataExists} for ${cacheKey}`);
      } catch (error) {
        console.error(`[EXECUTOR] ATA cache error: ${error}`);
        // Fallback to direct check
        const ataAccount = await connection.getAccountInfo(destATA);
        ataExists = ataAccount !== null;
      }
      
      if (!ataExists) {
        // Create ATA if not exists
        const createATAInstruction = createAssociatedTokenAccountInstruction(
          tradeKeypair.publicKey,    // Owner (trade wallet)
          destATA,                   // New ATA address
          new PublicKey(publicKey),  // Payer (user wallet)
          mintKey                    // Token mint
        );
        depositTx.add(createATAInstruction);
        console.log(`[order-executor] Created ATA instruction for ${mintKey.toBase58()}`);
        ataCache.set(cacheKey, true);
      } else {
        console.log(`[order-executor] ATA for ${mintKey.toBase58()} already exists, skipping creation`);
      }
      
      // Transfer SPL tokens
      const transferInstruction = createTransferInstruction(sourceATA, destATA, new PublicKey(publicKey), depositUnits, [], TOKEN_PROGRAM_ID);
      depositTx.add(transferInstruction);
      console.log(`[order-executor] Created transfer instruction for ${mintKey.toBase58()}`);

      // Include SOL fee buffer for PumpFun to cover wrapping and transaction fees
      // Removed unnecessary 0.001 SOL buffer - fees are handled by PumpFun API
      // and rent exemption is already accounted for separately
    }
    depositTx.feePayer = new PublicKey(publicKey);
    const { blockhash } = await connection.getLatestBlockhash();
    depositTx.recentBlockhash = blockhash;
  // Capture original order parameters for server-side execution
  const orderParams = { tradingSource, pumpAction, pumpUrl, orderType, inputToken, outputToken, amount, denominatedInSol, intervals, durationMinutes, publicKey };
  const depositRecord = await recordOrder({
    order_type: 'deposit',
    input_token: inputToken,
    output_token: '',
    amount: Number(amount),
    executed_amount: 0,
    price: 0,
    status: 'pending_deposit',
    details: JSON.stringify(orderParams),
    public_key: publicKey
  }, true);
    const serializedDeposit = depositTx.serialize({ requireAllSignatures: false });
    const base64Deposit = Buffer.from(serializedDeposit).toString('base64');
    return logResponse({
      success: true,
      transaction: base64Deposit,
      transactionId: depositRecord.id
    }, 200);

    
    if (!['instant', 'twap', 'vwap'].includes(orderType)) {
      throw new Error("Invalid order type");
    }
    
    // Skip validation to support dynamic mint addresses
    
    if (inputToken === outputToken) {
      throw new Error("Input and output tokens must be different");
    }
    
    if (isNaN(amount)) {
      throw new Error("Invalid amount");
    }

    if (orderType === 'instant') {
       const amountInSmallestUnit = Math.floor(amount * 10 ** TOKENS[inputToken as keyof typeof TOKENS].decimals);
       log(`Fetching instant order quote...`);
       const priceResult = await getMarketPrice(inputToken, outputToken);
       if (!priceResult) {
         throw new Error("Failed to fetch market price");
       }
       
       log(`Current price: 1 ${inputToken} = ${priceResult.price} ${outputToken}`);
       const quote = await getJupiterQuote(inputToken, outputToken, amountInSmallestUnit);
       log(`Best quote: ${quote.outAmountDecimal} ${outputToken}`);
       log(`[TX_PREPARE] Starting transaction preparation for ${amount} ${inputToken}`);
       const swapResult = await prepareSwapTransaction(quote, publicKey);
       log(`[TX_PREPARED] Transaction generated, signing and executing on server side`);
       // Sign and send transaction on server side
       try {
         const txSignature = await signAndSendTransaction(swapResult.swapTransaction);
         const record = await recordOrder({
           order_type: 'instant',
           input_token: inputToken,
           output_token: outputToken,
           amount,
           executed_amount: quote.outAmountDecimal,
           price: priceResult.price,
           status: 'success',
           details: `Transaction executed with signature ${txSignature}`,
           public_key: publicKey,
           tx_id: txSignature
         }, true);
         log(`Transaction executed and recorded (ID ${record.id})`);
         return logResponse({
           success: true,
           transactionId: record.id,
           txSignature
         }, 200);
       } catch (err) {
         const errorMsg = getErrorMessage(err);
         log(`Error executing transaction: ${errorMsg}`, 'error');
         await recordOrder({
           order_type: 'instant',
           input_token: inputToken,
           output_token: outputToken,
           amount,
           executed_amount: 0,
           price: priceResult.price,
           status: 'failed',
           details: `Execution failed: ${errorMsg}`,
           public_key: publicKey
         }, false);
         // Refund logic: return SOL deposit on failure
         if (inputToken === 'SOL') {
           try {
             const lamports = Math.floor(amount * 10 ** TOKENS.SOL.decimals);
             const refundTx = new Transaction().add(
               SystemProgram.transfer({
                 fromPubkey: tradeKeypair.publicKey,
                 toPubkey: new PublicKey(publicKey),
                 lamports
               })
             );
             refundTx.feePayer = tradeKeypair.publicKey;
             refundTx.recentBlockhash = (await connection.getRecentBlockhash()).blockhash;
             refundTx.sign(tradeKeypair);
             const refundSig = await connection.sendRawTransaction(refundTx.serialize());
             await connection.confirmTransaction(refundSig);
             log(`Refund successful: ${refundSig}`);
             await recordOrder({
               order_type: 'refund',
               input_token: 'SOL',
               output_token: '',
               amount,
               executed_amount: 0,
               price: 0,
               status: 'refunded',
               details: `Refunded after failure (sig ${refundSig})`,
               public_key: publicKey,
               tx_id: refundSig
             }, true);
           } catch (refundError) {
             const refundMsg = getErrorMessage(refundError);
             log(`Refund failed: ${refundMsg}`, 'error');
           }
         }
         return logResponse({
           success: false,
           error: errorMsg
         }, 500);
       }
    } 
    else if (orderType === 'twap') {
      // Auto-scaling logic for TWAP: if intervals and duration not provided and denominatedInSol=true
      let effectiveIntervals: number;
      let effectiveDuration: number;
      if (intervals === undefined && durationMinutes === undefined && denominatedInSol) {
        effectiveDuration = 1440; // minutes
        // scale intervals based on SOL value
        const solValue = amount;
        const valueTiers = [
          { max: 0.01, intervals: 4 },
          { max: 0.1, intervals: 8 },
          { max: 1, intervals: 16 },
          { max: Infinity, intervals: 24 }
        ];
        const tier = valueTiers.find(t => solValue < t.max)!;
        effectiveIntervals = tier.intervals;
        if (dailyAllocation !== undefined) {
          const allocationRatio = Math.min(solValue / dailyAllocation, 1);
          const scaledIntervals = Math.ceil(effectiveIntervals * allocationRatio);
          effectiveIntervals = Math.max(scaledIntervals, 1);
        }
      } else {
        effectiveDuration = durationMinutes ?? 5;
        effectiveIntervals = Math.max(intervals ?? 4, 1);
      }
      // ensure at least 1 interval
      effectiveIntervals = Math.max(effectiveIntervals, 1);
      const amountPerInterval = amount / effectiveIntervals;
      const intervalMs = (effectiveDuration * 60 * 1000) / effectiveIntervals;
      let totalExecuted = 0;
      const results: ExecutionResult[] = [];
      log(`Starting TWAP order: ${amount} ${inputToken} → ${outputToken}`);
      for (let i = 0; i < effectiveIntervals; i++) {
        log(`Interval ${i + 1}/${intervals} started`);
        try {
          const priceResult = await getMarketPrice(inputToken, outputToken);
          if (!priceResult) {
            throw new Error("Failed to fetch market price");
          }
          log(`Current price: 1 ${inputToken} = ${priceResult.price} ${outputToken}`);
          const amountInSmallestUnit = Math.floor(amountPerInterval * 10 ** TOKENS[inputToken as keyof typeof TOKENS].decimals);
          const quote = await getJupiterQuote(inputToken, outputToken, amountInSmallestUnit);
          log(`Best quote: ${quote.outAmountDecimal} ${outputToken}`);
          log(`[TWAP TX] Preparing interval ${i+1} transaction for ${amountPerInterval} ${inputToken}`);
          const swapResult = await prepareSwapTransaction(quote, publicKey);
          log(`[TWAP TX PREPARED] Interval ${i+1} transaction ready (tx length: ${swapResult.swapTransaction?.length})`);
          const rec = await recordOrder({
            order_type: 'twap',
            input_token: inputToken,
            output_token: outputToken,
            amount: amountPerInterval,
            executed_amount: quote.outAmountDecimal,
            price: priceResult.price,
            status: 'pending',
            details: `TWAP interval ${i + 1}/${intervals}`,
            public_key: publicKey
          }, true);
          log(`[TWAP] Recorded interval ${i + 1} with record ID ${rec.id}`);
          results.push({
            interval: i + 1,
            amount: amountPerInterval,
            price: priceResult.price,
            executedAmount: quote.outAmountDecimal,
            swapTransaction: swapResult.swapTransaction,
            needsSigning: true,
            status: "pending",
            transactionId: rec.id,
            _log: "Transaction generated - awaiting user signing"
          });
          totalExecuted += amountPerInterval;
        } catch (error) {
          const errorMessage = getErrorMessage(error);
          log(`Error in interval ${i + 1}: ${errorMessage}`, 'error');
          results.push({
            interval: i + 1,
            amount: amountPerInterval,
            price: 0,
            executedAmount: 0,
            status: "failed",
            error: errorMessage
          });
          await recordOrder({
            order_type: 'twap',
            input_token: inputToken,
            output_token: outputToken,
            amount: amountPerInterval,
            executed_amount: 0,
            price: 0,
            status: 'failed',
            details: `TWAP interval ${i + 1}/${intervals} failed: ${errorMessage}`,
            public_key: publicKey
          }, false);
        }
      }
      log(`TWAP order completed. Total executed: ${totalExecuted} ${inputToken}`);
      return logResponse({
        success: true,
        totalExecuted,
        initialAmount: amount,
        intervalMs,
        results,
        orderType: 'twap'
      });
    } 
    else if (orderType === 'vwap') {
      if (isNaN(durationMinutes) || durationMinutes <= 0) {
        throw new Error("Invalid duration");
      }
      const startTime = Date.now();
      const endTime = startTime + durationMinutes * 60 * 1000;
      let remainingAmount = amount;
      let lastExecutionTime = startTime;
      let totalExecuted = 0;
      const results: ExecutionResult[] = [];
      log(`Starting VWAP order: ${amount} ${inputToken} → ${outputToken}`);
      log(`Duration: ${durationMinutes} minutes`);
      let executionCount = 0;
      while (Date.now() < endTime && remainingAmount > 0 && executionCount < 10) {
        try {
          log(`Remaining: ${remainingAmount} ${inputToken}`);
          log(`Time left: ${(endTime - Date.now())/60000} minutes`);
          const priceResult = await getMarketPrice(inputToken, outputToken);
          if (!priceResult) {
            throw new Error("Failed to fetch market price");
          }
          log(`Current price: 1 ${inputToken} = ${priceResult.price} ${outputToken}`);
          const timeElapsed = (Date.now() - lastExecutionTime) / 1000;
          const dynamicAmount = Math.min((amount * timeElapsed) / (durationMinutes * 60), remainingAmount);
          log(`Calculated amount: ${dynamicAmount} ${inputToken}`);
          if (dynamicAmount <= 0.0001) {
            log("Amount too small, skipping...");
            await sleep(1000);
            continue;
          }
          const amountInSmallestUnit = Math.floor(dynamicAmount * 10 ** TOKENS[inputToken as keyof typeof TOKENS].decimals);
          const quote = await getJupiterQuote(inputToken, outputToken, amountInSmallestUnit);
          log(`Best quote: ${quote.outAmountDecimal} ${outputToken}`);
          log(`[VWAP TX] Preparing execution ${executionCount} transaction for ${dynamicAmount} ${inputToken}`);
          const swapResult = await prepareSwapTransaction(quote, publicKey);
          log(`[VWAP TX PREPARED] Execution ${executionCount} transaction ready (tx length: ${swapResult.swapTransaction?.length})`);
          remainingAmount -= dynamicAmount;
          totalExecuted += dynamicAmount;
          lastExecutionTime = Date.now();
          executionCount++;
          const rec = await recordOrder({
            order_type: 'vwap',
            input_token: inputToken,
            output_token: outputToken,
            amount: dynamicAmount,
            executed_amount: quote.outAmountDecimal,
            price: priceResult.price,
            status: 'pending',
            details: `VWAP execution ${executionCount}, remaining: ${remainingAmount}`,
            public_key: publicKey
          }, true);
          log(`[VWAP] Recorded execution ${executionCount} with record ID ${rec.id}`);
          results.push({
            amount: dynamicAmount,
            price: priceResult.price,
            executedAmount: quote.outAmountDecimal,
            swapTransaction: swapResult.swapTransaction,
            needsSigning: true,
            status: "pending",
            remaining: remainingAmount,
            transactionId: rec.id,
            _log: "Transaction generated - awaiting user signing"
          });
          const remainingTime = (endTime - Date.now()) / 1000;
          if (remainingTime > 0 && remainingAmount > 0) {
            const sleepTime = Math.min(5000, (remainingTime * 1000) / Math.max(1, remainingAmount / (dynamicAmount || 0.1)));
            log(`Sleeping ${sleepTime/1000}s...`);
            await sleep(sleepTime);
          }
        } catch (error) {
          const errorMessage = getErrorMessage(error);
          log(`Execution error: ${errorMessage}`, 'error');
          results.push({
            amount: 0,
            price: 0,
            executedAmount: 0,
            status: "failed",
            error: errorMessage
          });
          await recordOrder({
            order_type: 'vwap',
            input_token: inputToken,
            output_token: outputToken,
            amount: 0,
            executed_amount: 0,
            price: 0,
            status: 'failed',
            details: `VWAP execution failed: ${errorMessage}`,
            public_key: publicKey
          }, false);
          log("Waiting 5 seconds before retry...");
          await sleep(5000);
        }
      }
      log(`VWAP order completed. Total executed: ${totalExecuted} ${inputToken}`);
      return logResponse({
        success: true,
        totalExecuted,
        initialAmount: amount,
        results,
        orderType: 'vwap'
      });
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[EXECUTOR] Error executing order: ${errorMessage}`, error);
    await recordOrder({
      order_type: 'unknown',
      input_token: '',
      output_token: '',
      amount: 0,
      executed_amount: 0,
      price: 0,
      status: 'failed',
      details: errorMessage,
      public_key: ''
    }, false);
    if (error instanceof Error) {
      console.error(`[EXECUTOR] Error stack: ${error.stack}`, 'debug');
    }
    return logResponse({
      success: false,
      error: errorMessage,
      _status: 'failed'
    }, 500);
  } finally {
    ataCache.clear(); // Prevent memory leaks
  }
}