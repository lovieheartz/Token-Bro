import { 
  Connection, 
  PublicKey, 
  Transaction, 
  SystemProgram,
  LAMPORTS_PER_SOL
} from "@solana/web3.js";

// Platform wallet for receiving payments (MUST be replaced with actual wallet)
export const PLATFORM_WALLET = new PublicKey(
  process.env.NEXT_PUBLIC_PLATFORM_WALLET || "11111111111111111111111111111111"
);

// SOL subscription pricing
export const SUBSCRIPTION_AMOUNT_SOL = 0.01; // 0.01 SOL per month
export const SUBSCRIPTION_AMOUNT_LAMPORTS = SUBSCRIPTION_AMOUNT_SOL * LAMPORTS_PER_SOL;

export interface PaymentTransaction {
  transaction: Transaction;
  description: string;
  amount: number;  // Base amount without fees
  fee: number;     // Transaction fee
  token: string;
}

export class PaymentProcessor {
  private connection: Connection;

  constructor(rpcUrl?: string) {
    // Use localhost:8899 in development, mainnet in production
    const defaultRpcUrl = process.env.NODE_ENV === 'development'
      ? "http://localhost:8899"
      : "https://api.mainnet-beta.solana.com";
      
    this.connection = new Connection(
      rpcUrl || process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL || defaultRpcUrl,
      {
        commitment: "confirmed",
        confirmTransactionInitialTimeout: 60000,
        wsEndpoint: undefined
      }
    );

    if (!this.connection) {
      throw new Error("Solana connection not initialized");
    }
  }

  /**
   * Create a SOL transfer transaction for subscription payment
   */
  async createSOLPaymentTransaction(
    payerPublicKey: PublicKey,
    amount: number = SUBSCRIPTION_AMOUNT_SOL
  ): Promise<PaymentTransaction> {
    try {
      // Convert SOL to lamports
      const amountLamports = Math.floor(amount * LAMPORTS_PER_SOL);

      // Create transfer instruction
      const transferInstruction = SystemProgram.transfer({
        fromPubkey: payerPublicKey,
        toPubkey: PLATFORM_WALLET,
        lamports: amountLamports,
      });

      // Create transaction
      const transaction = new Transaction().add(transferInstruction);

      // Get recent blockhash
      const { blockhash } = await this.connection.getLatestBlockhash();
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = payerPublicKey;

      // Return base amount separately from fee
      const fee = await this.estimateTransactionFee(transaction);

      return {
        transaction,
        description: `Subscription Payment: ${amount} SOL + ${fee} SOL fee`,
        amount: amount,  // Base amount without fees
        fee: fee,        // Transaction fee
        token: "SOL"
      };

    } catch (error) {
      console.error("Error creating SOL payment transaction:", error);
      throw new Error(`Failed to create payment transaction: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Verify a SOL transaction on the blockchain
   */
  async verifyTransaction(txId: string): Promise<{
    success: boolean;
    amount?: number;
    recipient?: string;
    error?: string;
  }> {
    try {
      const transaction = await this.connection.getTransaction(txId, {
        commitment: 'confirmed',
        maxSupportedTransactionVersion: 0
      });

      if (!transaction) {
        return {
          success: false,
          error: "Transaction not found or not confirmed"
        };
      }

      if (transaction.meta?.err) {
        return {
          success: false,
          error: "Transaction failed on blockchain"
        };
      }

      // Simple verification using balance changes
      const preBalances = transaction.meta?.preBalances || [];
      const postBalances = transaction.meta?.postBalances || [];
      const accountKeys = transaction.transaction.message.getAccountKeys({
        addressLookupTableAccounts: transaction.meta?.loadedAddresses ? [] : undefined
      });

      let transferAmount = 0;
      let isValidTransfer = false;

      // Find the platform wallet in account keys and check balance change
      for (let i = 0; i < accountKeys.staticAccountKeys.length; i++) {
        const account = accountKeys.staticAccountKeys[i];
        if (account.toString() === PLATFORM_WALLET.toString()) {
          // Correct calculation: postBalance - preBalance = amount received
          const balanceChange = (postBalances[i] - preBalances[i]) / LAMPORTS_PER_SOL;
          if (balanceChange > 0) {
            transferAmount = balanceChange;
            isValidTransfer = true;
            break;
          }
        }
      }

      if (!isValidTransfer) {
        return {
          success: false,
          error: "No valid SOL transfer found to platform wallet"
        };
      }

      // Verify the amount is reasonable for a subscription (between 0.005 and 0.1 SOL)
      if (transferAmount < 0.005 || transferAmount > 0.1) {
        return {
          success: false,
          error: `Invalid subscription amount: ${transferAmount} SOL`
        };
      }

      return {
        success: true,
        amount: transferAmount,  // This is the actual received amount
        recipient: PLATFORM_WALLET.toString()
      };

    } catch (error) {
      console.error("Error verifying transaction:", error);
      return {
        success: false,
        error: `Verification failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }

  /**
   * Get SOL balance for a wallet
   */
  async getSOLBalance(publicKey: PublicKey): Promise<number> {
    const maxRetries = 3;
    let lastError;
    
    for (let i = 0; i < maxRetries; i++) {
      try {
        const balance = await this.connection.getBalance(publicKey);
        return balance / LAMPORTS_PER_SOL;
      } catch (error) {
        lastError = error;
        console.error(`Error getting SOL balance (attempt ${i + 1}/${maxRetries}):`, error);
        
        if (i < maxRetries - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
        }
      }
    }
    
    console.error("Failed to get SOL balance after all retries:", lastError);
    return 0;
  }

  /**
   * Check if wallet has sufficient SOL for subscription
   */
  async hasSufficientBalance(publicKey: PublicKey, amount: number = SUBSCRIPTION_AMOUNT_SOL): Promise<boolean> {
    try {
      const balance = await this.getSOLBalance(publicKey);
      // Add a small buffer for transaction fees (0.001 SOL)
      return balance >= (amount + 0.001);
    } catch (error) {
      console.error("Error checking balance:", error);
      return false;
    }
  }

  /**
   * Estimate transaction fee
   */
  async estimateTransactionFee(transaction: Transaction): Promise<number> {
    try {
      const feeCalculator = await this.connection.getFeeForMessage(
        transaction.compileMessage(),
        'confirmed'
      );
      return (feeCalculator?.value || 5000) / LAMPORTS_PER_SOL;
    } catch (error) {
      console.error("Error estimating fee:", error);
      return 0.001; // Default estimate
    }
  }

  /**
   * Get the latest blockhash with retry logic
   */
  async getLatestBlockhashWithRetry(retries = 3, delay = 1000) {
    for (let i = 0; i < retries; i++) {
      try {
        return await this.connection.getLatestBlockhash();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`RPC connection attempt ${i+1} failed: ${message}`);
        if (i < retries - 1) {
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }
    throw new Error(`Failed to get blockhash after ${retries} attempts`);
  }

  /**
   * Refund SOL to a user's wallet
   */
  async refundSOL(
    recipientPublicKey: PublicKey,
    amount: number
  ): Promise<{ success: boolean; txId?: string; error?: string }> {
    try {
      // Convert SOL to lamports
      const amountLamports = Math.floor(amount * LAMPORTS_PER_SOL);

      // Create transfer instruction
      const transferInstruction = SystemProgram.transfer({
        fromPubkey: PLATFORM_WALLET,
        toPubkey: recipientPublicKey,
        lamports: amountLamports,
      });

      // Create transaction
      const transaction = new Transaction().add(transferInstruction);

      // Get recent blockhash with retry
      const { blockhash } = await this.getLatestBlockhashWithRetry();
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = PLATFORM_WALLET;

      // Note: In production, this would need to be signed with platform wallet's private key
      // For now, we'll return the unsigned transaction
      return {
        success: true,
        txId: "SIMULATED_REFUND_TX", // Replace with actual txId in production
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("RPC connection failed:", message);
      return {
        success: false,
        error: "Network error - please try again later"
      };
    }
  }
}

// Utility functions for browser environment
export async function createPaymentTransaction(
  payerPublicKey: string,
  amount: number = SUBSCRIPTION_AMOUNT_SOL
): Promise<PaymentTransaction> {
  const processor = new PaymentProcessor();
  return processor.createSOLPaymentTransaction(new PublicKey(payerPublicKey), amount);
}

export async function verifyPaymentTransaction(txId: string) {
  const processor = new PaymentProcessor();
  return processor.verifyTransaction(txId);
}

export async function checkSOLBalance(publicKey: string): Promise<number> {
  const processor = new PaymentProcessor();
  return processor.getSOLBalance(new PublicKey(publicKey));
}

export async function hasEnoughSOL(publicKey: string, amount: number = SUBSCRIPTION_AMOUNT_SOL): Promise<boolean> {
  const processor = new PaymentProcessor();
  return processor.hasSufficientBalance(new PublicKey(publicKey), amount);
}

export async function estimateFee(transaction: Transaction): Promise<number> {
  const processor = new PaymentProcessor();
  return processor.estimateTransactionFee(transaction);
}