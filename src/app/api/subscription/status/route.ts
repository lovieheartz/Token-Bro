import { NextRequest, NextResponse } from "next/server";
import { getSubscriptionDB, initializeDatabase } from "@/lib/database";

// Cache for database initialization status
let databaseInitialized = false;

// Initialize database with caching
async function ensureDatabaseInitialized() {
  if (databaseInitialized) {
    return;
  }

  try {
    await initializeDatabase();
    databaseInitialized = true;
  } catch (error) {
    console.error('[DATABASE] Failed to initialize:', error);
    throw error;
  }
}

// In-memory cache for subscription status
interface CachedSubscriptionStatus {
  hasSubscription: boolean;
  status: string;
  message: string;
  subscription?: {
    id?: number;
    expiresAt?: string | null;
    paymentAmount?: number;
    paymentToken?: string;
    createdAt?: string;
    status?: string;
  };
}

const statusCache = new Map<string, { data: CachedSubscriptionStatus; timestamp: number }>();
const CACHE_TTL = 15000; // 15 seconds

function getCachedStatus(publicKey: string) {
  const cached = statusCache.get(publicKey);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL)) {
    return cached.data;
  }
  return null;
}

function setCachedStatus(publicKey: string, data: CachedSubscriptionStatus) {
  statusCache.set(publicKey, {
    data,
    timestamp: Date.now()
  });

  // Clean up old cache entries
  if (statusCache.size > 100) {
    const oldestEntries = Array.from(statusCache.entries())
      .sort((a, b) => a[1].timestamp - b[1].timestamp)
      .slice(0, 50);

    oldestEntries.forEach(([key]) => statusCache.delete(key));
  }
}

export async function GET(request: NextRequest) {
  const startTime = Date.now();

  try {
    const { searchParams } = new URL(request.url);
    const publicKey = searchParams.get('publicKey');

    if (!publicKey) {
      return NextResponse.json(
        { error: "Public key is required" },
        { status: 400 }
      );
    }

    // Validate public key format (basic validation)
    if (publicKey.length < 32 || publicKey.length > 50) {
      return NextResponse.json(
        { error: "Invalid public key format" },
        { status: 400 }
      );
    }

    // Check cache first
    const cachedResult = getCachedStatus(publicKey);
    if (cachedResult) {
      console.log(`[SUBSCRIPTION] Cache hit for: ${publicKey} (${Date.now() - startTime}ms)`);
      return NextResponse.json(cachedResult);
    }

    console.log(`[SUBSCRIPTION] Checking status for: ${publicKey}`);

    // Initialize database only if needed
    await ensureDatabaseInitialized();
    
    const subscriptionDB = getSubscriptionDB();
    
    // Get subscription status
    const subscription = await subscriptionDB.getSubscriptionByPublicKey(publicKey);
    
    if (!subscription) {
      const result = {
        hasSubscription: false,
        status: 'none',
        message: 'No subscription found. Subscribe to start trading!'
      };

      // Cache the "no subscription" result too
      setCachedStatus(publicKey, result);

      console.log(`[SUBSCRIPTION] No subscription found for ${publicKey} (${Date.now() - startTime}ms)`);
      return NextResponse.json(result);
    }

    // Check if subscription is active and not expired
    const now = new Date();
    const expiresAt = subscription.expires_at ? new Date(subscription.expires_at) : null;
    const isExpired = expiresAt && expiresAt < now;

    let result;

    if (subscription.status === 'active' && !isExpired) {
      result = {
        hasSubscription: true,
        status: 'active',
        subscription: {
          id: subscription.id,
          expiresAt: subscription.expires_at,
          paymentAmount: subscription.payment_amount,
          paymentToken: subscription.payment_token,
          createdAt: subscription.created_at
        },
        message: 'Subscription is active'
      };
    } else if (isExpired) {
      // Update expired subscription asynchronously
      subscriptionDB.updateSubscription(subscription.id!, { status: 'expired' }).catch(error => {
        console.error('[SUBSCRIPTION] Failed to update expired status:', error);
      });

      result = {
        hasSubscription: false,
        status: 'expired',
        subscription: {
          id: subscription.id,
          expiresAt: subscription.expires_at
        },
        message: 'Subscription has expired. Please renew to continue trading!'
      };
    } else {
      result = {
        hasSubscription: false,
        status: subscription.status,
        subscription: {
          id: subscription.id,
          status: subscription.status,
          createdAt: subscription.created_at
        },
        message: subscription.status === 'pending'
          ? 'Subscription payment is pending confirmation'
          : 'Subscription is inactive. Please subscribe to start trading!'
      };
    }

    // Cache the result
    setCachedStatus(publicKey, result);

    console.log(`[SUBSCRIPTION] Status check completed for ${publicKey} (${Date.now() - startTime}ms)`);
    return NextResponse.json(result);
    
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const duration = Date.now() - startTime;
    console.error(`[SUBSCRIPTION] Status check error after ${duration}ms:`, errorMessage);

    return NextResponse.json(
      { error: "Failed to check subscription status", details: errorMessage },
      { status: 500 }
    );
  }
}