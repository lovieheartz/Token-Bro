"use client";

import { Suspense, useState } from "react";
import { Hero } from "@/components/hero";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { SubscriptionBanner } from "@/components/subscription-banner";
import { SubscriptionModal } from "@/components/subscription-modal";
import { ThemeProvider } from "@/components/theme-provider";
import { TradingForm } from "@/components/trading-form";
import { TwapDashboard } from "../components/twap-dashboard";
import { WalletConnection } from "@/components/wallet-connection";

export default function Home() {
  // Wallet state
  const [walletConnected, setWalletConnected] = useState(false);
  const [walletAddress, setWalletAddress] = useState("");
  const [balance, setBalance] = useState("0.0000");
  // Subscription modal state
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);
  const [subscriptionUpdateTrigger, setSubscriptionUpdateTrigger] = useState(0);
  // Bots refresh trigger
  const [botsTrigger, setBotsTrigger] = useState(0);
  // Tab state
  const [activeTab, setActiveTab] = useState<"orders" | "bots">("orders");
  // Global status log
  const [statusLog, setStatusLog] = useState<string[]>([]);
  const handleStatus = (message: string) => {
    setStatusLog(prev => [...prev, message].slice(-100));
  };

  const openSubscriptionModal = () => {
    setSubscriptionModalOpen(true);
  };
  const closeSubscriptionModal = () => {
    setSubscriptionModalOpen(false);
    setSubscriptionUpdateTrigger(prev => prev + 1);
  };

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
      <div className="min-h-screen bg-[#0a0f1c] text-white">
        <Navbar />
        <main className="flex-1">
          <Hero />
          <div className="container mx-auto px-4 py-6 space-y-6">
            <div className="p-4 rounded-lg bg-[#0d1428] border border-cyan-500/20 cyber-card">
              <WalletConnection
                walletConnected={walletConnected}
                walletAddress={walletAddress}
                balance={balance}
                onConnect={setWalletConnected}
                onAddressChange={setWalletAddress}
                onBalanceChange={setBalance}
              />
            </div>
            
            <SubscriptionBanner
              publicKey={walletConnected ? walletAddress : null}
              onOpenSubscriptionModal={openSubscriptionModal}
              updateTrigger={subscriptionUpdateTrigger}
            />
            <SubscriptionModal
              isOpen={subscriptionModalOpen}
              onClose={closeSubscriptionModal}
              publicKey={walletAddress}
              onSubscriptionUpdate={closeSubscriptionModal}
            />
            
            <div className="relative mb-8">
              {/* Professional tab container */}
              <div className="flex bg-[#0d1428]/60 rounded-xl border border-cyan-500/20 p-1 backdrop-blur-sm">
                <button
                  className={`relative flex-1 py-4 px-6 font-semibold text-sm rounded-lg transition-all duration-300 ${
                    activeTab === "orders"
                      ? "bg-gradient-to-r from-cyan-500/20 to-blue-500/20 text-cyan-200 shadow-lg border border-cyan-400/30"
                      : "text-slate-400 hover:text-cyan-300 hover:bg-cyan-400/5"
                  }`}
                  onClick={() => setActiveTab("orders")}
                >
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-lg">📋</span>
                    <span>Trading Orders</span>
                  </div>
                  {activeTab === "orders" && (
                    <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-8 h-0.5 bg-cyan-400 rounded-full" />
                  )}
                </button>
                
                <button
                  className={`relative flex-1 py-4 px-6 font-semibold text-sm rounded-lg transition-all duration-300 ${
                    activeTab === "bots"
                      ? "bg-gradient-to-r from-cyan-500/20 to-blue-500/20 text-cyan-200 shadow-lg border border-cyan-400/30"
                      : "text-slate-400 hover:text-cyan-300 hover:bg-cyan-400/5"
                  }`}
                  onClick={() => setActiveTab("bots")}
                >
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-lg">🤖</span>
                    <span>Active Bots</span>
                  </div>
                  {activeTab === "bots" && (
                    <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-8 h-0.5 bg-cyan-400 rounded-full" />
                  )}
                </button>
              </div>
            </div>
            
            {/* Orders Tab Content */}
            <div hidden={activeTab !== "orders"} className="space-y-6">
              <div className="relative">
                {/* Professional header for orders section */}
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-r from-cyan-500/20 to-blue-500/20 flex items-center justify-center border border-cyan-400/30">
                      <span className="text-cyan-300 text-sm">📋</span>
                    </div>
                    <div>
                      <h2 className="text-xl font-semibold text-cyan-200">Trading Orders</h2>
                      <p className="text-sm text-slate-400">Create and manage your TWAP/VWAP trading strategies</p>
                    </div>
                  </div>
                  <div className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-medium">
                    LIVE
                  </div>
                </div>
                
                <div className="p-8 rounded-xl bg-gradient-to-br from-[#0d1428] to-[#111830] border border-cyan-500/20 cyber-card shadow-2xl">
                  <TradingForm
                    walletConnected={walletConnected}
                    walletAddress={walletAddress}
                    onSubscriptionRequired={openSubscriptionModal}
                    subscriptionUpdateTrigger={subscriptionUpdateTrigger}
                    onBotCreated={() => setBotsTrigger(prev => prev + 1)}
                    onStatus={handleStatus}
                  />
                </div>
              </div>
            </div>
            
            {/* Bots Tab Content */}
            <div hidden={activeTab !== "bots"} className="space-y-6">
              <div className="relative">
                {/* Professional header for bots section */}
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-r from-cyan-500/20 to-blue-500/20 flex items-center justify-center border border-cyan-400/30">
                      <span className="text-cyan-300 text-sm">🤖</span>
                    </div>
                    <div>
                      <h2 className="text-xl font-semibold text-cyan-200">Active Trading Bots</h2>
                      <p className="text-sm text-slate-400">Monitor and control your automated trading strategies</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-emerald-300 text-xs font-medium">MONITORING</span>
                  </div>
                </div>
                
                <div className="p-8 rounded-xl bg-gradient-to-br from-[#0d1428] to-[#111830] border border-cyan-500/20 cyber-card shadow-2xl">
                  <Suspense fallback={
                    <div className="flex items-center justify-center py-12">
                      <div className="flex items-center gap-3">
                        <div className="w-6 h-6 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                        <span className="text-cyan-300 font-medium">Loading trading bots...</span>
                      </div>
                    </div>
                  }>
                    <TwapDashboard updateTrigger={botsTrigger} />
                  </Suspense>
                </div>
              </div>
            </div>
          </div>
        </main>
        {/* Professional Global Status Log */}
        {statusLog.length > 0 && (
          <div className="container mx-auto px-4 pb-6">
            <div className="rounded-xl bg-gradient-to-br from-[#0d1428] to-[#111830] border border-cyan-500/20 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-cyan-500/10 bg-[#0d1428]/60">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-sm font-semibold text-cyan-200">Status Log</span>
                </div>
                <button
                  className="text-xs text-slate-400 hover:text-cyan-300 transition"
                  onClick={() => setStatusLog([])}
                >
                  Clear
                </button>
              </div>
              <div className="max-h-48 overflow-auto px-4 py-3 space-y-1">
                {statusLog.map((line, idx) => (
                  <div key={idx} className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap">
                    {line}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
        <Footer />
      </div>
    </ThemeProvider>
  );
}
