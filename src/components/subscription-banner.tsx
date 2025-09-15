"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CheckCircle, XCircle, Clock, AlertTriangle, CreditCard } from "lucide-react";

interface SubscriptionBannerProps {
  publicKey: string | null;
  onOpenSubscriptionModal: () => void;
  updateTrigger?: number;
}

interface SubscriptionStatus {
  hasSubscription: boolean;
  status: string;
  message: string;
  subscription?: {
    id: number;
    expiresAt: string;
    paymentAmount: number;
    paymentToken: string;
  };
}

export function SubscriptionBanner({ publicKey, onOpenSubscriptionModal, updateTrigger }: SubscriptionBannerProps) {
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const cacheRef = useRef<{ [key: string]: { data: SubscriptionStatus; timestamp: number } }>({});
  const lastCheckRef = useRef<number>(0);

  const CACHE_DURATION = 30000; // 30 seconds
  const DEBOUNCE_DELAY = 1000; // 1 second

  const checkSubscriptionStatus = useCallback(async (forceRefresh = false) => {
    if (!publicKey) {
      setSubscriptionStatus(null);
      setError(null);
      return;
    }

    // Debouncing
    const now = Date.now();
    if (now - lastCheckRef.current < DEBOUNCE_DELAY && !forceRefresh) {
      return;
    }
    lastCheckRef.current = now;

    // Check cache first
    const cached = cacheRef.current[publicKey];
    if (cached && (now - cached.timestamp < CACHE_DURATION) && !forceRefresh) {
      setSubscriptionStatus(cached.data);
      setError(null);
      return;
    }

    // Cancel any ongoing request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    abortControllerRef.current = new AbortController();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/subscription/status?publicKey=${encodeURIComponent(publicKey)}`, {
        signal: abortControllerRef.current.signal,
        headers: {
          'Cache-Control': 'no-cache'
        }
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
        throw new Error(errorData.error || `HTTP ${response.status}`);
      }

      const data = await response.json();

      // Cache the result
      cacheRef.current[publicKey] = {
        data,
        timestamp: now
      };

      setSubscriptionStatus(data);
      setError(null);
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        return; // Request was aborted, ignore
      }

      console.error("Error checking subscription:", error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to check subscription';
      setError(errorMessage);
      setSubscriptionStatus(null);
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
    }
  }, [publicKey]);

  useEffect(() => {
    if (publicKey) {
      checkSubscriptionStatus();
    } else {
      setSubscriptionStatus(null);
      setError(null);
    }
  }, [publicKey, updateTrigger, checkSubscriptionStatus]);

  // Refresh subscription status when window gets focus (with debouncing)
  useEffect(() => {
    const handleFocus = () => {
      if (publicKey) {
        checkSubscriptionStatus(true); // Force refresh on window focus
      }
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      // Cleanup on unmount
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [publicKey, checkSubscriptionStatus]);

  if (!publicKey) {
    return null;
  }

  if (loading) {
    return (
      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex items-center justify-center py-4">
            <div className="animate-pulse text-sm text-muted-foreground">
              Checking subscription status...
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Alert className="mb-6 border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950">
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-3">
            <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
            <div>
              <div className="font-semibold text-red-700 dark:text-red-300">
                Connection Error
              </div>
              <AlertDescription className="text-red-700 dark:text-red-300 mt-1">
                {error}
              </AlertDescription>
            </div>
          </div>
          <Button
            onClick={() => checkSubscriptionStatus(true)}
            variant="outline"
            size="sm"
            className="border-red-300 text-red-700 hover:bg-red-100 dark:border-red-700 dark:text-red-300 dark:hover:bg-red-900"
          >
            Retry
          </Button>
        </div>
      </Alert>
    );
  }

  if (!subscriptionStatus) {
    return null;
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950';
      case 'expired':
        return 'border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950';
      case 'pending':
        return 'border-yellow-200 bg-yellow-50 dark:border-yellow-800 dark:bg-yellow-950';
      default:
        return 'border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <CheckCircle className="h-4 w-4 text-green-600 dark:text-green-400" />;
      case 'expired':
        return <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />;
      case 'pending':
        return <Clock className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />;
      default:
        return <AlertTriangle className="h-4 w-4 text-blue-600 dark:text-blue-400" />;
    }
  };

  const getTextColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'text-green-700 dark:text-green-300';
      case 'expired':
        return 'text-red-700 dark:text-red-300';
      case 'pending':
        return 'text-yellow-700 dark:text-yellow-300';
      default:
        return 'text-blue-700 dark:text-blue-300';
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = date.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays > 0) {
      return `${diffDays} day${diffDays === 1 ? '' : 's'} remaining`;
    } else {
      return 'Expired';
    }
  };

  if (subscriptionStatus.status === 'active') {
    return (
      <Card className={`mb-6 ${getStatusColor(subscriptionStatus.status)}`}>
        <CardContent className="pt-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {getStatusIcon(subscriptionStatus.status)}
              <div>
                <div className={`font-semibold ${getTextColor(subscriptionStatus.status)}`}>
                  Premium Trading Active
                </div>
                <div className={`text-sm ${getTextColor(subscriptionStatus.status)}`}>
                  {subscriptionStatus.subscription?.expiresAt && 
                    formatDate(subscriptionStatus.subscription.expiresAt)
                  } • Unlimited access to all features
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge className="bg-green-500 text-white">
                Premium
              </Badge>
              <Button 
                onClick={onOpenSubscriptionModal}
                variant="outline"
                size="sm"
              >
                <CreditCard className="mr-2 h-4 w-4" />
                Manage
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Alert className={`mb-6 ${getStatusColor(subscriptionStatus.status)}`}>
      <div className="flex items-center justify-between w-full">
        <div className="flex items-center gap-3">
          {getStatusIcon(subscriptionStatus.status)}
          <div>
            <div className={`font-semibold ${getTextColor(subscriptionStatus.status)}`}>
              {subscriptionStatus.status === 'pending' && 'Payment Pending'}
              {subscriptionStatus.status === 'expired' && 'Subscription Expired'}
              {(subscriptionStatus.status === 'none' || subscriptionStatus.status === 'inactive') && 'Premium Subscription Required'}
            </div>
            <AlertDescription className={`${getTextColor(subscriptionStatus.status)} mt-1`}>
              {subscriptionStatus.status === 'pending' && 'Complete your payment to unlock trading features'}
              {subscriptionStatus.status === 'expired' && 'Your subscription has expired. Renew to continue trading'}
              {(subscriptionStatus.status === 'none' || subscriptionStatus.status === 'inactive') && 'Subscribe for 0.01 SOL/month to unlock unlimited trading'}
            </AlertDescription>
          </div>
        </div>
        <Button 
          onClick={onOpenSubscriptionModal}
          variant={subscriptionStatus.status === 'active' ? "outline" : "default"}
          size="sm"
        >
          <CreditCard className="mr-2 h-4 w-4" />
          {subscriptionStatus.status === 'pending' && 'Complete Payment'}
          {subscriptionStatus.status === 'expired' && 'Renew (0.01 SOL)'}
          {(subscriptionStatus.status === 'none' || subscriptionStatus.status === 'inactive') && 'Subscribe (0.01 SOL)'}
          {subscriptionStatus.status === 'active' && 'Manage'}
        </Button>
      </div>
    </Alert>
  );
}