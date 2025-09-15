import { NextRequest, NextResponse } from "next/server";
import { Connection, clusterApiUrl, Transaction, VersionedTransaction } from "@solana/web3.js";
import { getOrderDB } from "@/lib/database";
import { redactSensitiveFields, formatDebugLog } from "@/lib/log-utils";

import fs from "fs";
import path from "path";
import { processOrderFromDeposit } from "@/lib/order-executor";

const LOG_FILE_PATH = path.join(process.cwd(), "logs/submit-route.log");
try {
  fs.mkdirSync(path.dirname(LOG_FILE_PATH), { recursive: true });
} catch {}

const originalLog = console.log;
const originalError = console.error;
console.log = (...args: unknown[]) => {
  originalLog(...args);
  try {
    fs.appendFileSync(
      LOG_FILE_PATH,
      `[LOG ${new Date().toISOString()}] ${args
        .map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg)))
        .join(" ")}\n`
    );
  } catch {}
};
console.error = (...args: unknown[]) => {
  originalError(...args);
  try {
    fs.appendFileSync(
      LOG_FILE_PATH,
      `[ERROR ${new Date().toISOString()}] ${args
        .map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg)))
        .join(" ")}\n`
    );
  } catch {}
};

const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL || clusterApiUrl("mainnet-beta");

export async function POST(request: NextRequest) {
  try {
    const requestBody = await request.json();
    const { signedTransaction, transactionId } = requestBody;
    
    // Log request with redaction
    const redactedRequest = redactSensitiveFields(requestBody);
    console.log(formatDebugLog("/api/execute-order/submit", {
      Request: redactedRequest
    }));
    
    console.log(`[SUBMIT] Received signedTransaction (${signedTransaction?.length || 0} chars) for transactionId: ${transactionId} at ${new Date().toISOString()}`);
    if (!signedTransaction || !transactionId) {
      throw new Error("Missing required parameters");
    }

    // Get the database record
    const db = getOrderDB();
    const order = await db.getOrderById(transactionId);
    
    if (!order) {
      throw new Error("Transaction record not found");
    }

    // Deserialize and validate transaction
    const connection = new Connection(SOLANA_RPC_URL);
    const buffer = Buffer.from(signedTransaction, "base64");
    let txToSend;
    try {
      console.log(`[SUBMIT] Attempting VersionedTransaction.deserialize for transactionId: ${transactionId}`);
      txToSend = VersionedTransaction.deserialize(buffer);
      console.log(`[SUBMIT] VersionedTransaction.deserialize succeeded for transactionId: ${transactionId}`);
    } catch (versionError) {
      console.warn(`[SUBMIT] VersionedTransaction.deserialize failed for transactionId: ${transactionId}, falling back to Transaction.from`, versionError);
      txToSend = Transaction.from(buffer);
      console.log(`[SUBMIT] Legacy Transaction.from succeeded for transactionId: ${transactionId}`);
    }
    if (txToSend instanceof Transaction) {
      console.log(`[SUBMIT] txToSend is legacy Transaction for transactionId: ${transactionId}, verifying signatures`);
      if (!txToSend.verifySignatures()) {
        console.error(`[SUBMIT] verifySignatures failed for transactionId: ${transactionId}`);
        throw new Error("Invalid transaction signatures");
      }
      console.log(`[SUBMIT] verifySignatures passed for transactionId: ${transactionId}`);
    } else {
      console.log(`[SUBMIT] txToSend is VersionedTransaction for transactionId: ${transactionId}`);
    }
    console.log(`[SUBMIT] Sending raw transaction for transactionId: ${transactionId}`);
    let txid: string = '';
    const retries = 3;
    let attempt = 0;
    let delay = 2000; // 2 seconds initial delay
    let success = false;
    
    while (attempt < retries && !success) {
      try {
        console.log(`[SUBMIT] Attempt ${attempt + 1}/${retries} for transactionId: ${transactionId}`);
        txid = await connection.sendRawTransaction(txToSend.serialize(), { skipPreflight: true, preflightCommitment: "confirmed" });
        await connection.confirmTransaction(txid, "confirmed");
        console.log(`[SUBMIT] Confirmed deposit transaction for transactionId: ${transactionId} in attempt ${attempt + 1}`);
        console.log(`[SUBMIT] sendRawTransaction returned txid: ${txid} for transactionId: ${transactionId}`);
        success = true;
      } catch (error: unknown) {
        attempt++;
        const err = error as { logs?: unknown; transactionMessage?: string; message?: string };
        if (err.logs != null) {
          console.error(`[SUBMIT] Transaction simulation logs:`, err.logs);
        }
        const errMsg =
          typeof err.transactionMessage === "string"
            ? err.transactionMessage
            : typeof err.message === "string"
              ? err.message
              : "";
              
        if (errMsg.includes('Blockhash not found')) {
          console.log(`[SUBMIT] Blockhash expired for transactionId: ${transactionId}, requesting new deposit`);
          
          // Log blockhash error
          console.log(formatDebugLog("/api/execute-order/submit", {
            Response: {
              success: false,
              error: 'Blockhash expired',
              regenerate: true
            }
          }));
          
          return NextResponse.json({
            success: false,
            error: 'Blockhash expired, please regenerate deposit transaction',
            regenerate: true
          }, { status: 409 });
        }
        
        if (attempt < retries) {
          console.error(`[SUBMIT] Attempt ${attempt} failed: ${errMsg}. Retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
          delay *= 2; // Exponential backoff
        } else {
          console.error(`[SUBMIT] Transaction failed after ${retries} attempts: ${errMsg}`);
          console.error(formatDebugLog("/api/execute-order/submit", {
            Response: {
              success: false,
              error: errMsg
            }
          }));
          throw error;
        }
      }
    }

    // Determine original order type for auto-execution
    const depositParams = JSON.parse(order.details || '{}') as { orderType?: string };
    console.log(`[SUBMIT] Determining execution for deposit ID: ${transactionId}, original orderType: ${depositParams.orderType}`);
    if (depositParams.orderType === "instant") {
      console.log(`[SUBMIT] Starting server-side trade execution for deposit ID: ${transactionId}`);
      const executionResult = await processOrderFromDeposit(transactionId);
      console.log(`[SUBMIT] processOrderFromDeposit result for ID ${transactionId}:`, executionResult);
      if (!executionResult.success) {
        console.error(`[SUBMIT] Server-side execution failed for deposit ID ${transactionId}:`, executionResult.error);
        return NextResponse.json({ success: false, error: executionResult.error }, { status: 500 });
      }
      await db.updateOrder(transactionId, { status: "deposited", tx_id: txid });
      console.log(`[SUBMIT] Database updated for transactionId: ${transactionId} to status 'deposited'`);
      return NextResponse.json({
        success: true,
        executionSuccess: executionResult.success,
        txid,
        txSignature: txid,
        status: "deposited",
        tradeResults: executionResult.tradeResults
      });
    } else {
      // TWAP/VWAP: only mark deposit and await explicit start
      await db.updateOrder(transactionId, { status: "deposited", tx_id: txid });
      console.log(`[SUBMIT] Database updated for transactionId: ${transactionId} to status 'deposited' (awaiting explicit start)`);
      return NextResponse.json({
        success: true,
        txid,
        txSignature: txid,
        status: "deposited"
      });
    }

  } catch (error: unknown) {
    // Handle simulation failures (e.g. expired blockhash)
    const errObj = error as { transactionMessage?: string; logs?: unknown; transactionLogs?: unknown };
    const txMsg =
      typeof errObj.transactionMessage === "string"
        ? errObj.transactionMessage
        : error instanceof Error
          ? error.message
          : "Unknown error";
    console.error(`[SUBMIT] Simulation error:`, errObj);
    const responseError = txMsg.includes("Blockhash not found")
      ? "Transaction expired (blockhash not found). Please regenerate and sign again."
      : txMsg;
    return NextResponse.json({
      success: false,
      error: responseError,
      logs: errObj.logs ?? errObj.transactionLogs ?? []
    }, { status: 500 });
  }
}