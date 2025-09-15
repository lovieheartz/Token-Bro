"use client";

import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, CreditCard, CheckCircle, XCircle, Clock, AlertCircle, Wallet } from "lucide-react";

interface SubscriptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  publicKey: string | null;
  onSubscriptionUpdate: () => void;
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
    createdAt: string;
  };
}

export function SubscriptionModal({ isOpen, onClose, publicKey, onSubscriptionUpdate }: SubscriptionModalProps) {
  const [loading, setLoading] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);
  const [pendingTxId, setPendingTxId] = useState<string>("");
  const [pendingTransaction, setPendingTransaction] = useState<{
    serialized: string;
    description: string;
    subscriptionId?: number;
  } | null>(null);

  const checkSubscriptionStatus = useCallback(async () => {
    if (!publicKey) return;

    setLoading(true);
    try {
      const response = await fetch(`/api/subscription/status?publicKey=${publicKey}`);
      const data = await response.json();
      
      if (response.ok) {
        setSubscriptionStatus(data);
      } else {
        toast.error(data.error || "Failed to check subscription status");
      }
    } catch (error) {
      console.error("Error checking subscription:", error);
      toast.error("Failed to check subscription status");
    } finally {
      setLoading(false);
    }
  }, [publicKey]);

  // Check subscription status when modal opens
  useEffect(() => {
    if (isOpen && publicKey) {
      checkSubscriptionStatus();
    }
  }, [isOpen, publicKey, checkSubscriptionStatus]);

  const handleSubscribe = async () => {
    if (!publicKey) {
      toast.error("Please connect your wallet first");
      return;
    }

    setSubscribing(true);
    try {
      const response = await fetch("/api/subscription/subscribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ publicKey }),
      });

      const data = await response.json();

      if (response.ok) {
        setPendingTransaction({
          serialized: data.transaction.serialized,
          description: data.transaction.description,
          subscriptionId: data.subscription.id
        });
        toast.success("Subscription created! Please sign the transaction in your wallet.");
        await checkSubscriptionStatus();
      } else {
        if (data.error === "Insufficient SOL balance") {
          toast.error(`Insufficient SOL balance. You need ${data.required} SOL + fees but only have ${data.balance?.toFixed(4)} SOL`);
        } else {
          toast.error(data.error || "Failed to create subscription");
        }
      }
    } catch (error) {
      console.error("Error creating subscription:", error);
      toast.error("Failed to create subscription");
    } finally {
      setSubscribing(false);
    }
  };

  const handleSignTransaction = async () => {
    if (!pendingTransaction || !publicKey) {
      toast.error("No transaction to sign");
      return;
    }

    try {
      // Check if Phantom wallet is available
      interface PhantomWallet {
        isPhantom: boolean;
        isConnected: boolean;
        connect: () => Promise<void>;
        signAndSendTransaction: (transaction: unknown) => Promise<{ signature: string }>;
      }
      
      const solana = (window as unknown as Record<string, unknown>).solana as PhantomWallet | undefined;
      if (!solana || !solana.isPhantom) {
        toast.error("Phantom wallet not found. Please install Phantom wallet.");
        return;
      }

      // Connect to wallet if not connected
      if (!solana.isConnected) {
        await solana.connect();
      }

      // Deserialize transaction
      const { Transaction } = await import("@solana/web3.js");
      const transaction = Transaction.from(Buffer.from(pendingTransaction.serialized, 'base64'));

      toast.info("Please sign the transaction in your Phantom wallet...");

      // Sign and send transaction
      const signed = await solana.signAndSendTransaction(transaction);
      const txId = signed.signature;

      toast.success("Transaction signed! Confirming payment...");
      setPendingTxId(txId);
      setPendingTransaction(null);

      // Auto-confirm the payment
      await handleAutoConfirmPayment(txId);

    } catch (error) {
      console.error("Error signing transaction:", error);
      if (error instanceof Error && error.message.includes('User rejected')) {
        toast.error("Transaction cancelled by user");
      } else {
        toast.error("Failed to sign transaction");
      }
    }
  };

  const handleAutoConfirmPayment = async (txId: string) => {
    if (!publicKey || !subscriptionStatus?.subscription?.id) {
      toast.error("Missing required information for payment confirmation");
      return;
    }

    setConfirming(true);
    try {
      // Wait a moment for transaction to be confirmed on blockchain
      await new Promise(resolve => setTimeout(resolve, 3000));

      const response = await fetch("/api/subscription/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          publicKey,
          txId,
          subscriptionId: subscriptionStatus.subscription.id,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        toast.success(data.message);
        setPendingTxId("");
        await checkSubscriptionStatus();
        onSubscriptionUpdate();
      } else {
        toast.error(data.error || "Failed to confirm payment");
        // Keep the txId so user can manually retry
      }
    } catch (error) {
      console.error("Error confirming payment:", error);
      toast.error("Failed to confirm payment");
    } finally {
      setConfirming(false);
    }
  };

  const handleManualConfirmPayment = async () => {
    if (!publicKey || !pendingTxId.trim()) {
      toast.error("Please enter the transaction ID");
      return;
    }

    if (!subscriptionStatus?.subscription?.id) {
      toast.error("No pending subscription found");
      return;
    }

    await handleAutoConfirmPayment(pendingTxId.trim());
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-500';
      case 'expired':
        return 'bg-red-500';
      case 'pending':
        return 'bg-yellow-500';
      default:
        return 'bg-gray-500';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <CheckCircle className="h-4 w-4" />;
      case 'expired':
        return <XCircle className="h-4 w-4" />;
      case 'pending':
        return <Clock className="h-4 w-4" />;
      default:
        return <AlertCircle className="h-4 w-4" />;
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  if (loading) {
    return (
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Loading Subscription Status</DialogTitle>
            <DialogDescription>
              Please wait while we check your subscription details...
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-center p-6">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="ml-2">Checking subscription status...</span>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Subscription Management
          </DialogTitle>
          <DialogDescription>
            Manage your trading bot subscription (0.01 SOL/month)
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Current Status */}
          {subscriptionStatus && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  Current Status
                  <Badge className={`${getStatusColor(subscriptionStatus.status)} text-white`}>
                    {getStatusIcon(subscriptionStatus.status)}
                    <span className="ml-1 capitalize">{subscriptionStatus.status}</span>
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <p className="text-sm text-muted-foreground mb-3">
                  {subscriptionStatus.message}
                </p>
                
                {subscriptionStatus.subscription && (
                  <div className="space-y-2 text-xs">
                    {subscriptionStatus.subscription.expiresAt && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Expires:</span>
                        <span>{formatDate(subscriptionStatus.subscription.expiresAt)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Price:</span>
                      <span>{subscriptionStatus.subscription.paymentAmount} {subscriptionStatus.subscription.paymentToken}</span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Pending Transaction */}
          {pendingTransaction && (
            <Card className="border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm text-blue-700 dark:text-blue-300">
                  Ready to Sign
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <p className="text-sm text-blue-600 dark:text-blue-400 mb-4">
                  {pendingTransaction.description}
                </p>
                <Button 
                  onClick={handleSignTransaction}
                  className="w-full"
                >
                  <Wallet className="mr-2 h-4 w-4" />
                  Sign with Phantom Wallet
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Actions based on status */}
          {subscriptionStatus?.status === 'active' && (
            <Card className="border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-green-700 dark:text-green-300 mb-2">
                  <CheckCircle className="h-4 w-4" />
                  <span className="font-semibold">Subscription Active</span>
                </div>
                <p className="text-sm text-green-600 dark:text-green-400">
                  You have full access to all trading features. Your subscription will need to be renewed monthly.
                </p>
              </CardContent>
            </Card>
          )}

          {(subscriptionStatus?.status === 'none' || subscriptionStatus?.status === 'expired' || subscriptionStatus?.status === 'inactive') && !pendingTransaction && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Subscribe Now</CardTitle>
                <CardDescription>
                  Get unlimited access to all trading features for just 0.01 SOL per month
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="border rounded-lg p-4 bg-muted/50">
                    <div className="flex justify-between items-center mb-2">
                      <span className="font-semibold">Monthly Subscription</span>
                      <span className="text-2xl font-bold">0.01 SOL</span>
                    </div>
                    <ul className="text-sm text-muted-foreground space-y-1">
                      <li>• Unlimited trading orders</li>
                      <li>• TWAP & VWAP strategies</li>
                      <li>• Real-time analytics</li>
                      <li>• Jupiter API integration</li>
                    </ul>
                  </div>
                  
                  <Button 
                    onClick={handleSubscribe} 
                    disabled={subscribing}
                    className="w-full"
                  >
                    {subscribing ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Creating Subscription...
                      </>
                    ) : (
                      <>
                        <CreditCard className="mr-2 h-4 w-4" />
                        Subscribe for 0.01 SOL/month
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {subscriptionStatus?.status === 'pending' && !pendingTransaction && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Confirm Payment</CardTitle>
                <CardDescription>
                  Enter your SOL payment transaction ID to activate your subscription
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Transaction ID</label>
                    <input
                      type="text"
                      placeholder="Enter transaction ID..."
                      value={pendingTxId}
                      onChange={(e) => setPendingTxId(e.target.value)}
                      className="w-full px-3 py-2 border rounded-md bg-background"
                    />
                  </div>
                  
                  <Button 
                    onClick={handleManualConfirmPayment} 
                    disabled={confirming || !pendingTxId.trim()}
                    className="w-full"
                  >
                    {confirming ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Confirming Payment...
                      </>
                    ) : (
                      <>
                        <CheckCircle className="mr-2 h-4 w-4" />
                        Confirm Payment
                      </>
                    )}
                  </Button>
                  
                  {process.env.NODE_ENV === 'development' && (
                    <>
                      <div className="text-center text-sm text-muted-foreground">or</div>
                      <Button 
                        onClick={async () => {
                          try {
                            const response = await fetch('/api/subscription/test-activate', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                publicKey: publicKey,
                                subscriptionId: subscriptionStatus?.subscription?.id
                              })
                            });
                            
                            const data = await response.json();
                            
                            if (response.ok) {
                              toast.success(data.message);
                              await checkSubscriptionStatus();
                              onSubscriptionUpdate();
                            } else {
                              toast.error(data.error || 'Failed to activate test subscription');
                            }
                          } catch (error) {
                            console.error('Test activation error:', error);
                            toast.error('Failed to activate test subscription');
                          }
                        }}
                        variant="outline"
                        className="w-full border-orange-500 text-orange-600 hover:bg-orange-50"
                      >
                        🧪 Test Activate (Development Only)
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Instructions */}
          <Card className="border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950">
            <CardContent className="pt-6">
              <h4 className="font-semibold text-blue-700 dark:text-blue-300 mb-2">How to Subscribe:</h4>
              <ol className="text-sm text-blue-600 dark:text-blue-400 space-y-1 list-decimal list-inside">
                <li>Click &quot;Subscribe for 0.01 SOL/month&quot; to create a subscription</li>
                <li>Sign the transaction with your Phantom wallet</li>
                <li>Your subscription will be activated automatically</li>
                <li>Start trading with full access to all features!</li>
              </ol>
            </CardContent>
          </Card>
        </div>
      </DialogContent>
    </Dialog>
  );
}