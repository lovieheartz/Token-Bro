"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Wallet, Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface WalletConnectionProps {
  walletConnected: boolean;
  walletAddress: string;
  balance: string;
  onConnect: (connected: boolean) => void;
  onAddressChange: (address: string) => void;
  onBalanceChange: (balance: string) => void;
  variant?: "full" | "compact";
}

export function WalletConnection({
  walletConnected,
  walletAddress,
  balance,
  onConnect,
  onAddressChange,
  onBalanceChange,
  variant = "full",
}: WalletConnectionProps) {
  const [isConnecting, setIsConnecting] = useState(false);

  const connectWallet = async () => {
    setIsConnecting(true);
    try {
      let provider = null;
      // Check for Phantom wallet in multiple possible locations
      if (typeof window !== "undefined") {
        if (window.solana?.isPhantom) {
          provider = window.solana;
        } else if (window.phantom?.solana?.isPhantom) {
          provider = window.phantom.solana;
        }
      }

      if (!provider) {
        throw new Error("Phantom wallet not found");
      }

      const response = await provider.connect();
      const publicKey = response.publicKey.toString();
      
      onConnect(true);
      onAddressChange(publicKey);
      
      // Fetch wallet balance
      await fetchWalletBalance(publicKey);
      
      toast.success("Wallet connected successfully!");
    } catch (error: unknown) {
      console.error("Failed to connect wallet:", error);
      if (error && typeof error === 'object' && 'code' in error && error.code === 4001) {
        toast.error("User rejected the connection request.");
      } else {
        toast.error("Failed to connect wallet. Please make sure Phantom is installed and try again.");
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const disconnectWallet = async () => {
    try {
      if (typeof window !== "undefined" && "solana" in window) {
        const provider = (window as unknown as { solana: { disconnect: () => Promise<void> } }).solana;
        await provider.disconnect();
      }
      onConnect(false);
      onAddressChange("");
      onBalanceChange("0.0000");
      toast.success("Wallet disconnected");
    } catch (error) {
      console.error("Failed to disconnect wallet:", error);
    }
  };

  const fetchWalletBalance = async (publicKey: string) => {
    try {
      const response = await fetch("/api/wallet-info", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ publicKey }),
      });
      
      if (response.ok) {
        const data = await response.json();
        onBalanceChange(data.balance);
      }
    } catch (error) {
      console.error("Failed to fetch balance:", error);
    }
  };

  const copyAddress = () => {
    navigator.clipboard.writeText(walletAddress);
    toast.success("Address copied to clipboard!");
  };

  const shortenAddress = (address: string) => {
    return `${address.slice(0, 4)}...${address.slice(-4)}`;
  };

  if (!walletConnected) {
    return (
      <Button
        onClick={connectWallet}
        disabled={isConnecting}
        className="flex items-center gap-2"
        size={variant === "compact" ? "sm" : "lg"}
      >
        {isConnecting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Wallet className="h-4 w-4" />
        )}
        {isConnecting ? "Connecting..." : "Connect Wallet"}
      </Button>
    );
  }

  if (variant === "compact") {
    return (
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-gradient-to-r from-emerald-500/10 to-cyan-500/10 border border-emerald-400/30">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-emerald-500/20 flex items-center justify-center">
              <Wallet className="h-3 w-3 text-emerald-400" />
            </div>
            <div className="flex flex-col">
              <Button
                variant="ghost"
                size="sm"
                onClick={copyAddress}
                className="h-auto p-0 text-xs font-mono text-cyan-300 hover:text-cyan-200"
                title="Click to copy address"
              >
                {shortenAddress(walletAddress)}
              </Button>
              <span className="text-xs text-slate-500 font-mono">
                {balance} SOL
              </span>
            </div>
          </div>
        </div>
        <Button 
          variant="ghost" 
          size="sm" 
          onClick={disconnectWallet}
          className="text-slate-400 hover:text-red-400 hover:bg-red-500/10"
        >
          Disconnect
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4">
      {/* Header Card - Connection Status */}
      <Card className="bg-gradient-to-r from-[#0d1428] to-[#111830] border border-emerald-500/30 cyber-card shadow-xl">
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center border border-emerald-400/30">
                <Wallet className="h-5 w-5 text-emerald-400" />
              </div>
              <div>
                <span className="text-base font-bold text-emerald-300">Wallet Connected</span>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></div>
                  <span className="text-sm text-slate-400">Phantom Wallet</span>
                  <span className="hidden md:inline text-slate-500">•</span>
                  <span className="hidden md:inline text-sm text-slate-400">Mainnet Beta</span>
                  <div className="hidden md:flex items-center gap-1 ml-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-400"></div>
                    <span className="text-sm text-emerald-300">Active</span>
                  </div>
                </div>
              </div>
            </div>
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={disconnectWallet}
              className="text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all duration-200"
            >
              Disconnect
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Wallet Details Cards - Horizontal Layout */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Address Card */}
        <Card className="bg-gradient-to-r from-[#0d1428] to-[#111830] border border-cyan-500/20 cyber-card shadow-xl">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-2">Wallet Address</div>
                <span className="text-sm font-mono text-cyan-300 font-medium">
                  {shortenAddress(walletAddress)}
                </span>
              </div>
              <div className="flex items-center gap-2 ml-4">
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={copyAddress}
                  className="h-8 w-8 p-0 text-slate-400 hover:text-cyan-400 hover:bg-cyan-500/10"
                  title="Copy address"
                >
                  <Copy className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    window.open(
                      `https://explorer.solana.com/address/${walletAddress}`,
                      "_blank"
                    )
                  }
                  className="h-8 w-8 p-0 text-slate-400 hover:text-blue-400 hover:bg-blue-500/10"
                  title="View on Solana Explorer"
                >
                  <ExternalLink className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Balance Card */}
        <Card className="bg-gradient-to-r from-[#0d1428] to-[#111830] border border-emerald-500/20 cyber-card shadow-xl">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-2">SOL Balance</div>
                <div className="text-xl font-mono font-bold text-emerald-300">{balance}</div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500 mb-1">USD Value</div>
                <div className="text-lg font-mono text-slate-300">
                  ${(parseFloat(balance) * 85).toFixed(2)}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Network Status Card - Mobile Only */}
      <div className="block md:hidden">
        <Card className="bg-gradient-to-r from-[#0d1428] to-[#111830] border border-blue-500/20 cyber-card shadow-xl">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-2">Network</div>
                <div className="text-sm text-cyan-300 font-medium">Mainnet Beta</div>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-400"></div>
                <span className="text-sm text-emerald-300">Active</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}