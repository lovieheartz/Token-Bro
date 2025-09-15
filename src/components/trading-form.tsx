"use client";

import { Buffer } from "buffer";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Loader2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Transaction, VersionedTransaction } from "@solana/web3.js";

interface TradingFormProps {
  walletConnected: boolean;
  walletAddress: string;
  onSubscriptionRequired?: () => void;
  subscriptionUpdateTrigger?: number;
  onBotCreated?: () => void;
  onStatus?: (message: string) => void;
}


export function TradingForm({
  walletConnected,
  walletAddress,
  onSubscriptionRequired,
  subscriptionUpdateTrigger,
  onBotCreated,
  onStatus
}: TradingFormProps) {
  const [walletTokens, setWalletTokens] = useState<{ symbol: string; address: string }[]>([]);
  const [selectedToken, setSelectedToken] = useState(""); // holds 'custom' or mint address
  const [customTokenInput, setCustomTokenInput] = useState("");
  const [customMint, setCustomMint] = useState("");
  const [pumpAction, setPumpAction] = useState("buy");
  const [amount, setAmount] = useState("");
  const [spread, setSpread] = useState("0.5");
  const [dailyAllocation, setDailyAllocation] = useState("0");
  
  
  // Format value for display, showing up to 6 decimal places for small numbers
  const formatValue = (value: string) => {
    const num = parseFloat(value);
    if (isNaN(num)) return value;
    if (num < 0.001) {
      return num.toFixed(6);
    }
    return num.toString();
  };
  
  // Compute step for daily allocation slider
  const amountNum = parseFloat(amount);
  const step = isNaN(amountNum) ? 0.0001 : Math.min(0.0001, amountNum / 1000);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderType, setOrderType] = useState("twap");
  const [intervals, setIntervals] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("");
   // Toggle visibility of advanced TWAP options
  const [showAdvanced, setShowAdvanced] = useState(false);
  // Clamp daily allocation when amount changes
  useEffect(() => {
    const amt = parseFloat(amount || "0") || 0;
    const alloc = parseFloat(dailyAllocation || "0") || 0;
    if (alloc > amt) setDailyAllocation((amt || 0).toString());
  }, [amount, dailyAllocation, setDailyAllocation]);

  const shortTokenLabel = (label: string) => {
    if (!label) return label;
    if (label.length <= 8) return label;
    return `${label.slice(0, 4)}…${label.slice(-3)}`;
  };

  // Live price quote state
  const [quotePrice, setQuotePrice] = useState<number | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // Effective selected mint and labels (supports custom)
  const selectedMint = selectedToken === "custom" ? customMint : selectedToken;
  const selectedSymbol =
    walletTokens.find((t) => t.address === selectedMint)?.symbol || (selectedMint || "");
  const inTokenLabel = pumpAction === "buy" ? "SOL" : (selectedSymbol || "TOKEN");
  const outTokenLabel = pumpAction === "buy" ? (selectedSymbol || "TOKEN") : "SOL";

  // Auto-fetch quote when token or direction changes
  useEffect(() => {
    let cancelled = false;

    async function getQuote() {
      try {
        setQuoteError(null);

        // Require a valid non-SOL token for quotes
        if (!selectedMint || selectedMint === "SOL") {
          setQuotePrice(null);
          return;
        }

        setQuoteLoading(true);
        const inTok = pumpAction === "buy" ? "SOL" : selectedMint;
        const outTok = pumpAction === "buy" ? selectedMint : "SOL";

        const res = await fetch(
          `/api/price/${encodeURIComponent(inTok)}/${encodeURIComponent(outTok)}`
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        if (!cancelled) {
          const p = typeof data?.price === "number" ? data.price : null;
          setQuotePrice(p);
        }
      } catch {
        if (!cancelled) {
          setQuotePrice(null);
          setQuoteError("quote_failed");
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }

    getQuote();
    return () => {
      cancelled = true;
    };
  }, [selectedMint, pumpAction]);

  // Parse custom token input for Pump.fun URL or raw mint and set custom mint
  useEffect(() => {
    if (!customTokenInput) return;
    const input = customTokenInput.trim();
    try {
      // If full URL, try to extract mint after /coin/
      if (input.startsWith("http://") || input.startsWith("https://")) {
        const url = new URL(input);
        const parts = url.pathname.split("/").filter(Boolean);
        const coinIdx = parts.findIndex(p => p.toLowerCase() === "coin");
        const maybeMint = coinIdx >= 0 && parts[coinIdx + 1] ? parts[coinIdx + 1] : "";
        if (maybeMint && maybeMint.length >= 32) {
          setCustomMint(maybeMint);
        }
        return;
      }
      // If path-like /coin/<mint>
      if (input.toLowerCase().startsWith("/coin/")) {
        const maybeMint = input.slice(6);
        if (maybeMint && maybeMint.length >= 32) setCustomMint(maybeMint);
        return;
      }
      // If it looks like a base58 mint
      if (input.length >= 32 && !input.includes(" ")) {
        setCustomMint(input);
      }
    } catch {
      // Ignore parse errors; user may still select from dropdown
    }
  }, [customTokenInput]);

  const addStatus = (msg: string) => {
    const timestamp = new Date().toLocaleTimeString();
    const line = `[${timestamp}] ${msg}`;
    try {
      onStatus?.(line);
    } catch {}
  };

  // Fetch available wallet tokens
  useEffect(() => {
    if (walletConnected) {
      fetch("/api/wallet-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicKey: walletAddress })
      })
        .then(res => res.json())
        .then(data => {
          if (data.tokens) setWalletTokens(data.tokens);
        })
        .catch(err => console.error("Token fetch error:", err));
    }
  }, [walletConnected, walletAddress, subscriptionUpdateTrigger]);

  const handleSignTransaction = async (serialized: string, txId: number, depositAmount: number) => {
    try {
      addStatus("Opening Phantom for deposit signature...");
      const solana = window.solana;
      if (!solana?.isPhantom) {
        toast.error("Phantom wallet required");
        return;
      }
      if (!solana.isConnected) {
        await solana.connect();
      }
      const buffer = Buffer.from(serialized, "base64");
      let txObj;
      try {
        txObj = VersionedTransaction.deserialize(buffer);
      } catch {
        txObj = Transaction.from(buffer);
      }
      const signed = await solana.signTransaction(txObj);
      addStatus("Deposit signed, submitting to server...");
      const res = await fetch("/api/execute-order/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signedTransaction: Buffer.from(
          signed instanceof Transaction ? signed.serialize() : (signed as VersionedTransaction).serialize()
        ).toString("base64"), transactionId: txId })
      });
      const result = await res.json();
      if (result.success) {
        addStatus("Deposit confirmed on-chain");
        // Create TWAP bot and link it to the order
        try {
          const botRes = await fetch("/api/twap/bots", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              // Display symbol when available; fallback to mint
              tokenPair: (walletTokens.find(t => t.address === selectedMint)?.symbol) || selectedMint,
              // Use the actual deposit amount passed in to avoid race conditions with React state updates
              totalQuantity: depositAmount,
              publicKey: walletAddress,
              orderId: txId, // Link bot to the order
              parameters: {
                pumpAction,
                orderType,
                spread: parseFloat(spread),
                dailyAllocation: parseFloat(dailyAllocation),
                ...(showAdvanced
                  ? { intervals: parseInt(intervals, 10), durationMinutes: parseInt(durationMinutes, 10) }
                  : {})
              }
            })
          });
          if (!botRes.ok) {
            const errorBody = await botRes.json();
            throw new Error(`Bot creation failed: ${errorBody.error || botRes.statusText}`);
          }
          const botData = await botRes.json();
          console.log(`[TRADING-FORM] Created bot with ID: ${botData.id} for order ID: ${txId}`);
          
          // Update the order details to include the botId
          await fetch("/api/execute-order/update-bot-link", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderId: txId,
              botId: botData.id
            })
          });
          
          addStatus("TWAP bot created and linked to order");
        } catch (err) {
          addStatus("Bot creation failed");
          console.error(err);
        }
        onBotCreated?.();
      } else {
        addStatus(`Deposit submission failed: ${result.error}`);
        toast.error(result.error);
      }
    } catch (err) {
      addStatus("Deposit signing failed");
      console.error(err);
    }
    setIsSubmitting(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!walletConnected) {
      toast.error("Connect wallet first");
      return;
    }
    if (!selectedMint || !amount || !spread || !dailyAllocation) {
      toast.error("Complete all fields");
      setIsSubmitting(false);
      return;
    }
    if (orderType === "twap" && showAdvanced) {
      if (!intervals || !durationMinutes) {
        toast.error("Complete all TWAP parameters");
        setIsSubmitting(false);
        return;
      }
      if (parseInt(intervals, 10) < 1 || parseInt(durationMinutes, 10) < 1) {
        toast.error("TWAP parameters must be positive integers");
        setIsSubmitting(false);
        return;
      }
    }
    // Prevent invalid Pump.fun buy: require an SPL mint, not SOL placeholder
    if (pumpAction === "buy" && (selectedMint === "SOL" || selectedMint.trim() === "")) {
      toast.error("Select a Pump.fun token (mint address) to buy");
      return;
    }
    setIsSubmitting(true);
    addStatus("Generating deposit transaction...");
    const isBuy = pumpAction === "buy";
    const order = {
      tradingSource: "pumpfun",
      pumpUrl: `/coin/${selectedMint}`,
      pumpAction,
      amount: parseFloat(amount),
      denominatedInSol: isBuy,
      orderType: orderType,
      // For Pump.fun: buy uses SOL funding; sell uses the SPL mint input
      inputToken: isBuy ? "SOL" : selectedMint,
      outputToken: "",
      spread: parseFloat(spread),
      dailyAllocation: parseFloat(dailyAllocation),
      intervals: showAdvanced ? parseInt(intervals, 10) : undefined,
      durationMinutes: showAdvanced ? parseInt(durationMinutes, 10) : undefined,
      publicKey: walletAddress
    };
    try {
      const res = await fetch("/api/execute-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(order)
      });
      const data = await res.json();
      if (data.transaction) {
        addStatus("Deposit transaction created, awaiting signature");
        await handleSignTransaction(data.transaction, data.transactionId, order.amount);
      } else {
        addStatus(`Execution blocked: ${data.message || data.error}`);
        if (data.requiresSubscription && onSubscriptionRequired) {
          onSubscriptionRequired();
        }
        setIsSubmitting(false);
      }
    } catch (error) {
      console.error("Order submit error:", error);
      setIsSubmitting(false);
    }
  };



  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" /> New PumpFun TWAP
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Token Selection */}
              <div className="space-y-3">
                <label className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-purple-400"></span>
                  Select Token
                </label>
                <Select value={selectedToken} onValueChange={setSelectedToken}>
                  <SelectTrigger className="h-12 bg-[#111830] border-cyan-500/20 text-slate-300 hover:border-cyan-400/50 transition-all duration-200">
                    <SelectValue placeholder="Choose a token to trade" />
                  </SelectTrigger>
                  <SelectContent className="bg-[#111830] border-cyan-500/20">
                    {walletTokens.length === 0 ? (
                      <SelectItem value="no-tokens" disabled className="text-slate-500">
                        No tokens available
                      </SelectItem>
                    ) : (
                      <>
                        <SelectItem value="custom" className="text-slate-300 hover:bg-cyan-500/10 focus:bg-cyan-500/10">
                          ➕ Custom Token
                        </SelectItem>
                        {walletTokens.map(t => (
                          <SelectItem 
                            key={t.address} 
                            value={t.address}
                            className="text-slate-300 hover:bg-cyan-500/10 focus:bg-cyan-500/10"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-6 h-6 rounded-full bg-gradient-to-r from-purple-500/20 to-pink-500/20 flex items-center justify-center border border-purple-400/30 shrink-0">
                                <span className="text-xs font-bold text-purple-300">{t.symbol.slice(0, 2)}</span>
                              </div>
                              <span className="font-medium truncate max-w-[8rem]" title={t.symbol}>{t.symbol}</span>
                              <span className="text-xs text-slate-500 ml-auto shrink-0">{`${t.address.slice(0, 4)}...${t.address.slice(-4)}`}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </>
                    )}
                  </SelectContent>
                </Select>
                {selectedToken === "custom" && (
                  <div className="space-y-2">
                    <label className="text-xs text-slate-400">Custom Token URL or Mint</label>
                    <Input
                      placeholder="Paste Pump.fun URL or mint address"
                      value={customTokenInput}
                      onChange={e => setCustomTokenInput(e.target.value)}
                      className="h-10 bg-[#111830] border-cyan-500/20 text-slate-300 placeholder:text-slate-500"
                    />
                    {customMint && (
                      <div className="text-[10px] text-slate-500">
                        Selected: <span className="font-mono">{customMint.slice(0, 6)}…{customMint.slice(-6)}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {/* Action Section */}
              <div className="space-y-3">
                <label className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-cyan-400"></span>
                  Trading Action
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPumpAction("buy")}
                    className={`px-4 py-3 rounded-lg border transition-all duration-200 font-medium ${
                      pumpAction === "buy"
                        ? "bg-emerald-500/20 border-emerald-400 text-emerald-300 tron-glow shadow-lg shadow-emerald-500/20"
                        : "bg-[#111830] border-cyan-500/20 text-slate-300 hover:border-emerald-400/50 hover:text-emerald-400 hover:bg-emerald-500/5"
                    }`}
                  >
                    🚀 Buy
                  </button>
                  <button
                    type="button"
                    onClick={() => setPumpAction("sell")}
                    className={`px-4 py-3 rounded-lg border transition-all duration-200 font-medium ${
                      pumpAction === "sell"
                        ? "bg-red-500/20 border-red-400 text-red-300 tron-glow shadow-lg shadow-red-500/20"
                        : "bg-[#111830] border-cyan-500/20 text-slate-300 hover:border-red-400/50 hover:text-red-400 hover:bg-red-500/5"
                    }`}
                  >
                    📉 Sell
                  </button>
                </div>
              </div>
              
              {/* Order Type Section */}
              <div className="space-y-3">
                <label className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-blue-400"></span>
                  Order Execution Type
                </label>
                <Select value={orderType} onValueChange={setOrderType}>
                  <SelectTrigger className="h-12 bg-[#111830] border-cyan-500/20 text-slate-300 hover:border-cyan-400/50 transition-all duration-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-[#111830] border-cyan-500/20">
                    <SelectItem value="instant" className="text-slate-300 hover:bg-cyan-500/10">
                      ⚡ Instant Order
                    </SelectItem>
                    <SelectItem value="twap" className="text-slate-300 hover:bg-cyan-500/10">
                      📊 TWAP Strategy
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {/* Amount Section */}
            <div className="space-y-3">
              <label className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-yellow-400"></span>
                Trading Amount
              </label>
              <div className="relative">
                <Input
                  placeholder="Enter the amount (e.g., 0.1 SOL)"
                  type="number"
                  step="0.0001"
                  min="0"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  required
                  className="h-12 bg-[#111830] border-cyan-500/20 text-slate-300 placeholder:text-slate-500 hover:border-cyan-400/50 focus:border-cyan-400 transition-all duration-200 pr-24"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 font-medium pointer-events-none max-w-[90px] truncate text-right">
                  {pumpAction === "buy"
                    ? "SOL"
                    : shortTokenLabel(selectedMint ? (walletTokens.find(t => t.address === selectedMint)?.symbol || "TOKEN") : "TOKEN")}
                </div>
              </div>
              {amount && parseFloat(amount) > 0 && (
                <div className="text-xs text-slate-400 flex items-center gap-1">
                  <span className="w-1 h-1 rounded-full bg-green-400"></span>
                  <span>Amount: {parseFloat(amount).toFixed(4)} {pumpAction === "buy" ? "SOL" : (selectedMint ? walletTokens.find(t => t.address === selectedMint)?.symbol || "TOKEN" : "TOKEN")}</span>
                </div>
              )}
            </div>

            {/* Live Quote and Estimate */}
            {selectedMint && selectedMint !== "SOL" && (
              <div className="mt-1 space-y-1 text-xs text-muted-foreground">
                <div>
                  {quoteLoading
                    ? "Fetching quote…"
                    : quotePrice
                      ? `1 ${inTokenLabel} ≈ ${quotePrice.toFixed(6)} ${outTokenLabel}`
                      : quoteError
                        ? "Quote unavailable"
                        : null}
                </div>
                {quotePrice && amount && !isNaN(parseFloat(amount)) && parseFloat(amount) > 0 ? (
                  <div className="text-xs">
                    {(() => {
                      const amt = parseFloat(amount);
                      const est = amt * (quotePrice ?? 0);
                      // For buy: amount in SOL -> estimate in token; For sell: amount in token -> estimate in SOL
                      const estLabel = pumpAction === "buy" ? outTokenLabel : outTokenLabel;
                      return (
                        <span>Estimated: <span className="font-mono">{est.toFixed(4)} {estLabel}</span></span>
                      );
                    })()}
                  </div>
                ) : null}
              </div>
            )}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-sm">Spread</label>
                <span className="text-sm font-medium">{spread}%</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="5"
                step="0.1"
                value={spread}
                onChange={e => setSpread(e.target.value)}
                className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700"
              />
              <div className="text-xs text-gray-500">
                Range: 0.1% to 5%
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between items-center gap-3">
                <label className="text-sm">Daily Allocation</label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{formatValue(dailyAllocation)}</span>
                  <button
                    type="button"
                    onClick={() => setDailyAllocation(amount || "0")}
                    className="px-2 py-1 text-[11px] rounded-md border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/10 transition"
                  >
                    Max
                  </button>
                </div>
              </div>
              <input
                type="range"
                min="0"
                max={amount || 100}
                step={step}
                value={dailyAllocation}
                onChange={e => setDailyAllocation(e.target.value)}
                className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700"
              />
              <div className="text-xs text-gray-500">
                Max: {amount || 0} {pumpAction === "buy" ? "SOL" : "tokens"}
              </div>
            </div>
            {orderType === "twap" && (
              <>
                <Button
                  variant="link"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                >
                  {showAdvanced ? 'Hide Advanced' : 'Show Advanced'}
                </Button>
                {showAdvanced && (
                  <>
                    {/* Optional advanced: Number of intervals between trades */}
                    <Input
                        placeholder="Intervals"
                      type="number"
                      min={1}
                      step={1}
                      value={intervals}
                      onChange={e => setIntervals(e.target.value)}
                    />
                    {/* Optional advanced: Total TWAP duration in minutes */}
                    <Input
                        placeholder="Duration (minutes)"
                      type="number"
                      min={1}
                      step={1}
                      value={durationMinutes}
                      onChange={e => setDurationMinutes(e.target.value)}
                    />
                  </>
                )}
              </>
            )}
            <Button 
              type="submit" 
              className={`w-full h-12 font-semibold text-base transition-all duration-300 ${
                pumpAction === "buy"
                  ? "bg-emerald-500 hover:bg-emerald-400 text-emerald-50 border border-emerald-400/50 shadow-lg hover:shadow-emerald-500/25"
                  : "bg-red-500 hover:bg-red-400 text-red-50 border border-red-400/50 shadow-lg hover:shadow-red-500/25"
              } ${isSubmitting ? "animate-pulse" : ""}`}
              disabled={!walletConnected || isSubmitting}
            >
              {isSubmitting ? (
                <div className="flex items-center justify-center gap-2">
                  <Loader2 className="h-5 w-5 animate-spin"/>
                  <span>Generating Deposit...</span>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2">
                  <span>{pumpAction === "buy" ? "🚀" : "📉"}</span>
                  <span>Execute {pumpAction === "buy" ? "Buy" : "Sell"} Order</span>
                </div>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
