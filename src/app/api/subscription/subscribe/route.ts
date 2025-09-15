import { NextRequest, NextResponse } from "next/server";
import { getUserDB, getSubscriptionDB, initializeDatabase } from "@/lib/database";
import { createPaymentTransaction, checkSOLBalance, hasEnoughSOL, SUBSCRIPTION_AMOUNT_SOL } from "@/lib/payment";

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
    const { publicKey } = await request.json();
    
    if (!publicKey) {
      return NextResponse.json(
        { error: "Public key is required" },
        { status: 400 }
      );
    }

    console.log(`[SUBSCRIPTION] Creating subscription for: ${publicKey}`);
    
    const userDB = getUserDB();
    const subscriptionDB = getSubscriptionDB();
    
    // Get or create user
    const user = await userDB.createOrGetUser(publicKey);
    
    // Check if user already has an active subscription
    const hasActive = await subscriptionDB.hasActiveSubscription(publicKey);
    if (hasActive) {
      return NextResponse.json(
        { error: "User already has an active subscription" },
        { status: 400 }
      );
    }

    // Development mode: Skip balance check if RPC is unavailable
    const isDevelopment = process.env.NODE_ENV === 'development';
    const skipBalanceCheck = isDevelopment && process.env.SKIP_BALANCE_CHECK === 'true';

    // Check if user has sufficient SOL balance
    let balance = 0;
    let hasEnough = false;
    
    if (!skipBalanceCheck) {
      try {
        balance = await checkSOLBalance(publicKey);
        hasEnough = await hasEnoughSOL(publicKey, SUBSCRIPTION_AMOUNT_SOL);
      } catch (error) {
        console.error('[SUBSCRIPTION] RPC connection failed:', error);
        
        if (isDevelopment) {
          console.log('[SUBSCRIPTION] Development mode: Proceeding without balance check');
          balance = 1.0; // Mock balance for development
          hasEnough = true;
        } else {
          return NextResponse.json(
            { 
              error: "Network connection failed", 
              details: "Unable to connect to Solana network. Please check your internet connection and try again.",
              networkError: true
            },
            { status: 503 }
          );
        }
      }
      
      if (!hasEnough && !isDevelopment) {
        return NextResponse.json(
          { 
            error: "Insufficient SOL balance", 
            details: `Required: ${SUBSCRIPTION_AMOUNT_SOL} SOL + fees, Current balance: ${balance.toFixed(4)} SOL`,
            balance,
            required: SUBSCRIPTION_AMOUNT_SOL
          },
          { status: 400 }
        );
      }
    } else {
      console.log('[SUBSCRIPTION] Development mode: Skipping balance check');
      balance = 1.0; // Mock balance
      hasEnough = true;
    }

    // Create SOL payment transaction
    let paymentTransaction;
    
    if (skipBalanceCheck || isDevelopment) {
      // Mock transaction for development
      const { Transaction, SystemProgram, PublicKey } = await import('@solana/web3.js');
      const mockTx = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: new PublicKey(publicKey),
          toPubkey: new PublicKey(process.env.NEXT_PUBLIC_PLATFORM_WALLET || publicKey),
          lamports: SUBSCRIPTION_AMOUNT_SOL * 1000000000
        })
      );
      
      paymentTransaction = {
        transaction: mockTx,
        description: `Development Mode: Mock subscription payment (${SUBSCRIPTION_AMOUNT_SOL} SOL)`,
        amount: SUBSCRIPTION_AMOUNT_SOL,
        fee: 0.001,
        token: "SOL"
      };
    } else {
      try {
        paymentTransaction = await createPaymentTransaction(publicKey, SUBSCRIPTION_AMOUNT_SOL);
      } catch (error) {
        console.error('[SUBSCRIPTION] Error creating payment transaction:', error);
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        
        if (errorMsg.includes('fetch failed') || errorMsg.includes('network')) {
          return NextResponse.json(
            { 
              error: "Network connection failed", 
              details: "Unable to connect to Solana network. Please try again.",
              networkError: true
            },
            { status: 503 }
          );
        }
        
        return NextResponse.json(
          { error: "Failed to create payment transaction", details: errorMsg },
          { status: 500 }
        );
      }
    }

    // Calculate expiration date (30 days from now)
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

    // Create pending subscription record
    const subscription = await subscriptionDB.createSubscription({
      user_id: user.id,
      public_key: publicKey,
      status: 'pending',
      expires_at: expiresAt.toISOString(),
      payment_amount: SUBSCRIPTION_AMOUNT_SOL,
      payment_token: 'SOL'
    });

    console.log(`[SUBSCRIPTION] Created pending subscription ID: ${subscription.id}`);

    // Return the transaction for the frontend to sign and send
    return NextResponse.json({
      success: true,
      subscription: {
        id: subscription.id,
        amount: SUBSCRIPTION_AMOUNT_SOL,
        token: 'SOL',
        expiresAt: subscription.expires_at,
        balance: balance
      },
      transaction: {
        serialized: Buffer.from(paymentTransaction.transaction.serialize({ requireAllSignatures: false })).toString('base64'),
        description: paymentTransaction.description
      },
      message: skipBalanceCheck || isDevelopment 
        ? 'Development mode: Subscription created for testing. Transaction may not work on mainnet.'
        : 'Subscription created. Please sign and send the transaction to activate.',
      developmentMode: skipBalanceCheck || isDevelopment
    });
    
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[SUBSCRIPTION] Subscribe error:`, errorMessage);
    
    if (errorMessage.includes('fetch failed') || errorMessage.includes('network')) {
      return NextResponse.json(
        { 
          error: "Network connection failed", 
          details: "Unable to connect to Solana network. Please check your connection and try again. For development, set SKIP_BALANCE_CHECK=true in your .env file.",
          networkError: true
        },
        { status: 503 }
      );
    }
    
    return NextResponse.json(
      { error: "Failed to create subscription", details: errorMessage },
      { status: 500 }
    );
  }
}