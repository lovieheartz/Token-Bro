import { NextRequest, NextResponse } from "next/server";
import { getSubscriptionDB, initializeDatabase } from "@/lib/database";

// Initialize database
async function ensureDatabaseInitialized() {
  try {
    await initializeDatabase();
  } catch (error) {
    console.error('[DATABASE] Failed to initialize:', error);
  }
}

// TEST-ONLY ENDPOINT: Activate subscription without blockchain verification
export async function POST(request: NextRequest) {
  await ensureDatabaseInitialized();
  
  // Only allow in development environment
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json(
      { error: "Test endpoint only available in development" },
      { status: 403 }
    );
  }
  
  try {
    const { publicKey, subscriptionId } = await request.json();
    
    if (!publicKey || !subscriptionId) {
      return NextResponse.json(
        { error: "Public key and subscription ID are required" },
        { status: 400 }
      );
    }

    console.log(`[TEST] Activating subscription ${subscriptionId} for testing`);
    
    const subscriptionDB = getSubscriptionDB();
    
    // Get the subscription
    const subscription = await subscriptionDB.getSubscriptionByPublicKey(publicKey);
    if (!subscription || subscription.id !== subscriptionId) {
      return NextResponse.json(
        { error: "Subscription not found" },
        { status: 404 }
      );
    }

    // Calculate expiration date (30 days from now)
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

    // Update subscription to active
    const updatedSubscription = await subscriptionDB.updateSubscription(subscription.id!, {
      status: 'active',
      payment_tx_id: 'test_activation_' + Date.now(),
      expires_at: expiresAt.toISOString()
    });

    console.log(`[TEST] Subscription ${subscriptionId} activated for testing`);

    return NextResponse.json({
      success: true,
      subscription: {
        id: updatedSubscription.id,
        status: updatedSubscription.status,
        expiresAt: updatedSubscription.expires_at,
        paymentTxId: updatedSubscription.payment_tx_id,
        paymentAmount: updatedSubscription.payment_amount,
        paymentToken: updatedSubscription.payment_token
      },
      message: 'Test subscription activated successfully! Trading features are now available.'
    });
    
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[TEST] Test activation error:`, errorMessage);
    
    return NextResponse.json(
      { error: "Failed to activate test subscription", details: errorMessage },
      { status: 500 }
    );
  }
}