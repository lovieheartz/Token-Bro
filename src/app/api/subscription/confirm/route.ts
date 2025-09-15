import { NextRequest, NextResponse } from "next/server";
import { getSubscriptionDB, initializeDatabase } from "@/lib/database";
import { verifyPaymentTransaction, SUBSCRIPTION_AMOUNT_SOL } from "@/lib/payment";

// Initialize database
async function ensureDatabaseInitialized() {
  try {
    await initializeDatabase();
  } catch (error) {
    console.error('[DATABASE] Failed to initialize:', error);
  }
}

export async function POST(request: NextRequest) {
  await ensureDatabaseInitialized();
  
  try {
    const { publicKey, txId, subscriptionId } = await request.json();
    
    if (!publicKey || !txId || !subscriptionId) {
      return NextResponse.json(
        { error: "Public key, transaction ID, and subscription ID are required" },
        { status: 400 }
      );
    }

    console.log(`[SUBSCRIPTION] Confirming payment for subscription ${subscriptionId}, tx: ${txId}`);
    
    const subscriptionDB = getSubscriptionDB();
    
    // Get the subscription
    const subscription = await subscriptionDB.getSubscriptionByPublicKey(publicKey);
    if (!subscription || subscription.id !== subscriptionId) {
      return NextResponse.json(
        { error: "Subscription not found" },
        { status: 404 }
      );
    }

    if (subscription.status === 'active') {
      return NextResponse.json(
        { error: "Subscription is already active" },
        { status: 400 }
      );
    }

    // Verify transaction on Solana blockchain using our payment processor
    try {
      console.log(`[SUBSCRIPTION] Verifying SOL transaction: ${txId}`);
      
      const verification = await verifyPaymentTransaction(txId);

      if (!verification.success) {
        console.error(`[SUBSCRIPTION] Transaction verification failed: ${verification.error}`);
        return NextResponse.json(
          { error: verification.error || "Transaction verification failed" },
          { status: 400 }
        );
      }

      // Verify the payment amount is correct (allow some tolerance for rounding)
      const expectedAmount = subscription.payment_amount || SUBSCRIPTION_AMOUNT_SOL;
      const actualAmount = verification.amount || 0;
      const tolerance = 0.001; // 0.001 SOL tolerance

      if (Math.abs(actualAmount - expectedAmount) > tolerance) {
        console.error(`[SUBSCRIPTION] Amount mismatch: expected ${expectedAmount} SOL, got ${actualAmount} SOL`);
        return NextResponse.json(
          { 
            error: "Payment amount mismatch", 
            details: `Expected ${expectedAmount} SOL, received ${actualAmount} SOL` 
          },
          { status: 400 }
        );
      }

      console.log(`[SUBSCRIPTION] Transaction verified successfully: ${actualAmount} SOL`);
      
      // Calculate new expiration date (30 days from now)
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 30);

      // Update subscription to active
      const updatedSubscription = await subscriptionDB.updateSubscription(subscription.id!, {
        status: 'active',
        payment_tx_id: txId,
        expires_at: expiresAt.toISOString()
      });

      console.log(`[SUBSCRIPTION] Subscription ${subscriptionId} activated successfully`);

      return NextResponse.json({
        success: true,
        subscription: {
          id: updatedSubscription.id,
          status: updatedSubscription.status,
          expiresAt: updatedSubscription.expires_at,
          paymentTxId: updatedSubscription.payment_tx_id,
          paymentAmount: updatedSubscription.payment_amount,
          paymentToken: updatedSubscription.payment_token,
          verifiedAmount: actualAmount
        },
        message: 'Subscription activated successfully! You now have full access to trading features.'
      });

    } catch (blockchainError) {
      console.error(`[SUBSCRIPTION] Blockchain verification error:`, blockchainError);
      
      // If we can't verify on blockchain, we might want to mark as pending for manual review
      await subscriptionDB.updateSubscription(subscription.id!, {
        status: 'pending',
        payment_tx_id: txId
      });

      return NextResponse.json(
        { 
          error: "Unable to verify payment on blockchain", 
          details: "Payment marked as pending for manual review. Please contact support if this persists.",
          blockchainError: blockchainError instanceof Error ? blockchainError.message : 'Unknown blockchain error'
        },
        { status: 500 }
      );
    }
    
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[SUBSCRIPTION] Confirm payment error:`, errorMessage);
    
    return NextResponse.json(
      { error: "Failed to confirm payment", details: errorMessage },
      { status: 500 }
    );
  }
}