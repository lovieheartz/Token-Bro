"use client";

import { useState, useEffect, useRef, startTransition } from "react";
import { TwapBotRecord, BotStatus } from "@/lib/twap.server";
import { Button } from "@/components/ui/button";
import { formatQuantity } from "@/lib/utils";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Input } from "@/components/ui/input";

interface TwapDashboardProps {
  updateTrigger?: number;
}

interface BotParameters {
  pumpAction?: 'buy' | 'sell';
  [key: string]: unknown;
}

export function TwapDashboard({ updateTrigger }: TwapDashboardProps) {
  const [bots, setBots] = useState<(TwapBotRecord & { status: BotStatus })[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [loadingBots, setLoadingBots] = useState(true);
  const [filterStatus, setFilterStatus] = useState<"all" | BotStatus>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [loadingStates, setLoadingStates] = useState<Record<number, 'starting' | 'pausing' | 'resetting' | null>>({});
  const [lastActionTime, setLastActionTime] = useState<Record<number, number>>({});
  const sseConnectedRef = useRef<boolean>(false);
  const esRef = useRef<EventSource | null>(null);
  const updatesRef = useRef<Map<number, Partial<TwapBotRecord & { status: BotStatus; executed_quantity: number }>>>(new Map());
  const rafIdRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // One-time bootstrap + SSE subscription with reconnect + throttled updates
  useEffect(() => {
    let closed = false;

    async function fetchBots() {
      setLoadingBots(true);
      try {
        const response = await fetch("/api/twap/bots");
        const data = await response.json();
        
        if (!closed) {
          // Check if response is successful and data is an array
          if (response.ok && Array.isArray(data)) {
            const normalized = data.map((bot) => ({
              ...bot,
              executed_quantity: Number(bot.executed_quantity ?? 0),
              total_quantity: Number(bot.total_quantity ?? 0),
            }));
            setBots(normalized);
            setLoadingBots(false);
            // Optional: warn on NaN
            normalized.forEach((bot) => {
              if (Number.isNaN(bot.executed_quantity)) {
                const original = data.find((b) => b.id === bot.id);
                console.warn(`Non-numeric executed_quantity for bot ${bot.id}:`, original?.executed_quantity);
              }
              if (Number.isNaN(bot.total_quantity)) {
                const original = data.find((b) => b.id === bot.id);
                console.warn(`Non-numeric total_quantity for bot ${bot.id}:`, original?.total_quantity);
              }
            });
          } else {
            // API returned error or invalid data, use empty array
            console.warn("API returned invalid data or error:", data);
            setBots([]);
            setLoadingBots(false);
          }
        }
      } catch (error) {
        console.error("Failed to fetch bots:", error);
        setBots([]); // Set empty array on error
        setLoadingBots(false);
      }
    }

    fetchBots();

    let backoff = 1000;
    const maxBackoff = 15000;

    const scheduleFlush = () => {
      if (rafIdRef.current != null) return;
      rafIdRef.current = requestAnimationFrame(() => {
        const buffered = updatesRef.current;
        if (buffered.size > 0) {
          const mapCopy = new Map(buffered);
          updatesRef.current.clear();
          startTransition(() => {
            setBots((prev) =>
              prev.map((b) => {
                const upd = mapCopy.get(b.id);
                if (!upd) return b;
                const patch: Partial<TwapBotRecord & { status: BotStatus; executed_quantity: number }> = {};
                if (upd.executed_quantity != null) {
                  patch.executed_quantity = Number(upd.executed_quantity) || 0;
                }
                if (upd.status) {
                  patch.status = upd.status as BotStatus;
                }
                return { ...b, ...patch };
              })
            );
          });
        }
        rafIdRef.current = null;
      });
    };

    const connect = () => {
      if (closed) return;
      const es = new EventSource("/api/twap/events");
      esRef.current = es;

      es.onopen = () => {
        console.log("[TWAP-DASHBOARD] SSE connected");
        sseConnectedRef.current = true;
        setSseConnected(true);
        backoff = 1000;
        // Prime the UI with a fresh snapshot on connect
        fetchBots();
      };

      const onStatus: EventListener = (event) => {
        try {
          const { botId, status } = JSON.parse((event as MessageEvent).data as string) as { botId: number; status: BotStatus };
          updatesRef.current.set(Number(botId), { status });
          scheduleFlush();
        } catch (e) {
          console.error("Bad status event", e);
        }
      };

      const onExecuted: EventListener = (event) => {
        try {
          const { botId, executed_quantity } = JSON.parse((event as MessageEvent).data as string) as { botId: number; executed_quantity: number };
          updatesRef.current.set(Number(botId), { executed_quantity: Number(executed_quantity) || 0 });
          scheduleFlush();
        } catch (e) {
          console.error("Bad executed event", e);
        }
      };

      es.addEventListener("status", onStatus);
      es.addEventListener("executed", onExecuted);
      es.onerror = () => {
        console.warn("[TWAP-DASHBOARD] SSE error, reconnecting soon...");
        sseConnectedRef.current = false;
        setSseConnected(false);
        es.removeEventListener("status", onStatus);
        es.removeEventListener("executed", onExecuted);
        es.close();
        if (!closed) {
          reconnectTimerRef.current = setTimeout(connect, backoff);
          backoff = Math.min(backoff * 2, maxBackoff);
        }
      };
    };

    connect();

    // Poll when SSE not connected
    // Only poll when SSE is down to avoid extra load
    pollTimerRef.current = setInterval(() => {
      if (!sseConnectedRef.current) {
        fetchBots();
      }
    }, 10000);

    return () => {
      closed = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (esRef.current) {
        try {
          esRef.current.close();
        } catch {}
        esRef.current = null;
      }
      if (rafIdRef.current != null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      sseConnectedRef.current = false;
      setSseConnected(false);
    };
  }, [updateTrigger]);

  const startBot = async (bot: TwapBotRecord) => {
    try {
      // Debounce check - prevent rapid clicks
      const now = Date.now();
      const lastAction = lastActionTime[bot.id] || 0;
      if (now - lastAction < 1000) { // 1 second debounce
        console.log(`[TWAP-DASHBOARD] Ignoring rapid start click for bot ${bot.id}`);
        return;
      }
      setLastActionTime(prev => ({ ...prev, [bot.id]: now }));
      
      // Get the orderId from bot parameters
      const orderId = bot.parameters?.orderId;
      if (!orderId) {
        console.error(`[TWAP-DASHBOARD] No orderId found for bot ${bot.id}`);
        return;
      }
      
      console.log(`[TWAP-DASHBOARD] Starting bot ${bot.id} using orderId: ${orderId}`);
      
      // Set loading state
      setLoadingStates(prev => ({ ...prev, [bot.id]: 'starting' }));
      
      // Do not optimistically set to running; wait for backend/SSE to confirm
      // This prevents calling pause while the order is not yet executing server-side
      
      try {
        const response = await fetch(`/api/execute-order/start/${orderId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            id: orderId,
            publicKey: bot.public_key || bot.parameters?.publicKey 
          })
        });
        
        const result = await response.json();
        
        if (!response.ok) {
          console.error(`[TWAP-DASHBOARD] Start failed for bot ${bot.id}:`, result.error);
          // Ensure UI reflects non-running state on failure
          setBots((prev) => prev.map((b) => (b.id === bot.id ? { ...b, status: "idle" as BotStatus } : b)));

          // Show user-friendly error message
          let userMessage = result.error || 'Unknown error occurred';

          // Convert technical errors to user-friendly messages
          if (userMessage.includes('Insufficient SOL balance')) {
            // Extract wallet address if available
            const walletMatch = userMessage.match(/([A-Za-z0-9]{32,})/);
            const walletAddress = walletMatch ? walletMatch[1] : 'trading wallet';
            userMessage = `Trading requires more SOL for network fees.\n\nPlease send at least 0.01 SOL to the trading wallet:\n${walletAddress}\n\nAfter funding, try starting the bot again.`;
          } else if (userMessage.includes('Quantity mismatch')) {
            userMessage = 'Trading failed due to network or liquidity issues. Please try again later.';
          } else if (userMessage.includes('No trades were executed')) {
            userMessage = 'No trades could be executed. This may be due to network issues or insufficient liquidity.';
          }

          if (typeof window !== 'undefined' && typeof window.alert === 'function') {
            alert(`Failed to start bot: ${userMessage}`);
          }
        } else {
          console.log(`[TWAP-DASHBOARD] Bot ${bot.id} started successfully`);
        }
      } catch (error) {
        console.error(`[TWAP-DASHBOARD] Network error starting bot ${bot.id}:`, error);
        setBots((prev) => prev.map((b) => (b.id === bot.id ? { ...b, status: "idle" as BotStatus } : b)));
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
          alert(`Network error: Failed to start bot`);
        }
      } finally {
        // Clear loading state
        setLoadingStates(prev => ({ ...prev, [bot.id]: null }));
      }
    } catch (error) {
      console.error("Failed to start bot execution:", error);
      setLoadingStates(prev => ({ ...prev, [bot.id]: null }));
    }
  };

  const pauseBot = async (bot: TwapBotRecord) => {
    try {
      // Debounce check - prevent rapid clicks
      const now = Date.now();
      const lastAction = lastActionTime[bot.id] || 0;
      if (now - lastAction < 1000) { // 1 second debounce
        console.log(`[TWAP-DASHBOARD] Ignoring rapid pause click for bot ${bot.id}`);
        return;
      }
      setLastActionTime(prev => ({ ...prev, [bot.id]: now }));
      
      const orderId = bot.parameters?.orderId;
      if (!orderId) {
        console.error(`[TWAP-DASHBOARD] No orderId found for bot ${bot.id}`);
        return;
      }
      
      console.log(`[TWAP-DASHBOARD] Pausing bot ${bot.id} using orderId: ${orderId}`);

      // Set loading state
      setLoadingStates(prev => ({ ...prev, [bot.id]: 'pausing' }));

      // Pre-flight: refetch latest status to avoid pausing after completion
      try {
        const latest = await fetch("/api/twap/bots");
        if (latest.ok) {
          const botsList = await latest.json();
          const fresh = (botsList as Array<TwapBotRecord | (TwapBotRecord & { status: BotStatus })>).find((b) => Number(b.id) === Number(bot.id));
          if (fresh && 'status' in fresh && fresh.status && fresh.status !== "running") {
            // Sync UI and abort pause
            setBots((prev) => prev.map((b) => b.id === bot.id ? { ...b, status: fresh.status as BotStatus } : b));
            if (typeof window !== 'undefined' && typeof window.alert === 'function') {
              alert(`Bot #${bot.id} is ${String('status' in fresh ? fresh.status : 'unknown')}; cannot pause now.`);
            }
            setLoadingStates(prev => ({ ...prev, [bot.id]: null }));
            return;
          }
        }
      } catch {}

      // Optimistically set to paused to give immediate feedback (server will reconcile via SSE)
      setBots((prev) => prev.map((b) => b.id === bot.id ? { ...b, status: "paused" as BotStatus } : b));
      
      try {
        const response = await fetch(`/api/execute-order/pause/${orderId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            id: orderId,
            publicKey: bot.public_key || bot.parameters?.publicKey 
          })
        });
        
        const result = await response.json();
        
        if (!response.ok) {
          console.error(`[TWAP-DASHBOARD] Pause failed for bot ${bot.id}:`, result.error);
          // Revert to previous state on failure
          setBots((prev) => prev.map((b) => (b.id === bot.id ? { ...b, status: "running" as BotStatus } : b)));
          // Show error toast if available
          if (typeof window !== 'undefined' && typeof window.alert === 'function') {
            alert(`Failed to pause bot: ${result.error}`);
          }
        } else {
          console.log(`[TWAP-DASHBOARD] Bot ${bot.id} paused successfully`);
        }
      } catch (error) {
        console.error(`[TWAP-DASHBOARD] Network error pausing bot ${bot.id}:`, error);
        setBots((prev) => prev.map((b) => (b.id === bot.id ? { ...b, status: "running" as BotStatus } : b)));
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
          alert(`Network error: Failed to pause bot`);
        }
      } finally {
        // Clear loading state
        setLoadingStates(prev => ({ ...prev, [bot.id]: null }));
      }
    } catch (error) {
      console.error("Failed to pause bot execution:", error);
      setLoadingStates(prev => ({ ...prev, [bot.id]: null }));
    }
  };


  const resetBot = async (bot: TwapBotRecord) => {
    try {
      // Confirm action with the user
      if (typeof window !== 'undefined' && !window.confirm(`Reset bot #${bot.id}? This will stop execution and refund remaining funds.`)) {
        return;
      }

      // Debounce check - prevent rapid clicks
      const now = Date.now();
      const lastAction = lastActionTime[bot.id] || 0;
      if (now - lastAction < 1000) { // 1 second debounce
        console.log(`[TWAP-DASHBOARD] Ignoring rapid reset click for bot ${bot.id}`);
        return;
      }
      setLastActionTime(prev => ({ ...prev, [bot.id]: now }));
      
      const orderId = bot.parameters?.orderId;
      if (!orderId) {
        console.error(`[TWAP-DASHBOARD] No orderId found for bot ${bot.id}`);
        return;
      }
      
      console.log(`[TWAP-DASHBOARD] Resetting bot ${bot.id} using orderId: ${orderId}`);
      
      // Set loading state
      setLoadingStates(prev => ({ ...prev, [bot.id]: 'resetting' }));

      // Pre-flight: ensure server thinks we can reset (only executing or paused permitted)
      try {
        const latest = await fetch("/api/twap/bots");
        if (latest.ok) {
          const botsList = await latest.json();
          const fresh = (botsList as Array<TwapBotRecord | (TwapBotRecord & { status: BotStatus })>).find((b) => Number(b.id) === Number(bot.id));
          const freshStatus = (fresh && 'status' in fresh ? fresh.status : undefined) as BotStatus | undefined;
          if (freshStatus === 'completed') {
            setBots((prev) => prev.map((b) => b.id === bot.id ? { ...b, status: freshStatus } : b));
            if (typeof window !== 'undefined' && typeof window.alert === 'function') {
              alert(`Bot #${bot.id} has completed execution. Reset is disabled after completion.`);
            }
            setLoadingStates(prev => ({ ...prev, [bot.id]: null }));
            return;
          }
        }
      } catch {}
      
      try {
        const resetResp = await fetch(`/api/execute-order/reset/${orderId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            id: orderId,
            publicKey: bot.public_key || bot.parameters?.publicKey 
          })
        });
        if (!resetResp.ok) {
          const body = await resetResp.json().catch(() => ({}));
          const err = (body && (body.error || body.message)) || `HTTP ${resetResp.status}`;
          if (typeof window !== 'undefined' && typeof window.alert === 'function') {
            alert(`Failed to reset bot: ${err}`);
          }
          setLoadingStates(prev => ({ ...prev, [bot.id]: null }));
          return;
        }
      } catch (error) {
        console.error("Failed to reset bot execution:", error);
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
          alert(`Network error: Failed to reset bot`);
        }
        setLoadingStates(prev => ({ ...prev, [bot.id]: null }));
        return;
      }
      
      try {
        await fetch(`/api/twap/bots/${bot.id}`, { method: "DELETE" });
      } catch (error) {
        console.error("Failed to delete bot:", error);
      }
      
      // Remove bot from UI
      setBots((prev) => prev.filter((b) => b.id !== bot.id));
    } catch (error) {
      console.error("Failed to reset bot execution:", error);
    } finally {
      // Clear loading state
      setLoadingStates(prev => ({ ...prev, [bot.id]: null }));
    }
  };


  const filteredBots = bots.filter((b) => {
    const statusOk = filterStatus === "all" ? true : b.status === filterStatus;
    const textOk = searchTerm.trim().length === 0 ? true : (b.token_pair || "").toLowerCase().includes(searchTerm.toLowerCase());
    return statusOk && textOk;
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className={`inline-block h-2 w-2 rounded-full ${sseConnected ? 'bg-green-500' : 'bg-yellow-500'}`}></span>
          <span>{sseConnected ? 'Live updates' : 'Reconnecting...'}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Filter:</span>
          <div className="w-40">
            <Select value={filterStatus} onValueChange={(v) => setFilterStatus(v as ("all" | BotStatus))}>
              <SelectTrigger>
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="idle">Idle</SelectItem>
                <SelectItem value="running">Running</SelectItem>
                <SelectItem value="paused">Paused</SelectItem>
                <SelectItem value="stopped">Stopped</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="w-56">
          <Input
            placeholder="Search token..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {loadingBots && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="border rounded-lg p-4 shadow-sm animate-pulse">
              <div className="h-4 w-24 bg-gray-200 rounded mb-4" />
              <div className="h-2 w-full bg-gray-200 rounded mb-2" />
              <div className="h-2 w-3/4 bg-gray-200 rounded mb-4" />
              <div className="flex gap-2">
                <div className="h-8 w-20 bg-gray-200 rounded" />
                <div className="h-8 w-20 bg-gray-200 rounded" />
                <div className="h-8 w-20 bg-gray-200 rounded" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loadingBots && filteredBots.length === 0 && (
        <div className="text-sm text-muted-foreground">No bots to display.</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
        {filteredBots.map((bot) => {
          const total = Number(bot.total_quantity) || 0;
          const executed = Number(bot.executed_quantity) || 0;
          const pct = total > 0 ? Math.min(100, Math.max(0, (executed / total) * 100)) : 0;
          
          // Debug logging
          console.log(`[TWAP-DASHBOARD] Rendering bot ${bot.id}:`, {
            id: bot.id,
            status: bot.status,
            token_pair: bot.token_pair,
            parameters: bot.parameters,
            total_quantity: bot.total_quantity,
            executed_quantity: bot.executed_quantity
          });
          
          return (
            <div key={bot.id} className="relative p-6 rounded-2xl bg-gradient-to-br from-slate-900/90 via-slate-800/90 to-slate-900/90 backdrop-blur-sm border border-slate-700/50 shadow-2xl hover:shadow-cyan-500/20 hover:border-cyan-400/30 transition-all duration-500 group overflow-hidden">
              {/* Animated background gradient (non-interactive) */}
              <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/5 via-transparent to-blue-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
              
              {/* Bot ID Badge */}
              <div className="absolute top-4 left-4 px-3 py-1 rounded-full bg-gradient-to-r from-cyan-500/20 to-blue-500/20 border border-cyan-400/30 backdrop-blur-sm">
                <span className="text-xs font-bold text-cyan-300">Bot #{bot.id}</span>
              </div>
              
              {/* Status indicator dot */}
              <div className="absolute top-4 right-4">
                <div className={`w-3 h-3 rounded-full ${
                  bot.status === "running" ? "bg-emerald-400 animate-pulse" :
                  bot.status === "paused" ? "bg-amber-400" :
                  bot.status === "stopped" ? "bg-red-400" :
                  bot.status === "completed" ? "bg-green-400" :
                  "bg-slate-400"
                }`} />
              </div>
              
              {/* Header with Bot Info */}
              <div className="flex items-center justify-between mb-6 mt-8">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-500/20 flex items-center justify-center border border-cyan-400/30 relative overflow-hidden">
                    <div className="absolute inset-0 bg-gradient-to-br from-cyan-400/10 to-blue-400/10 animate-pulse" />
                    <span className="text-lg font-bold text-cyan-300 relative z-10">🤖</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-xl">Trading Bot #{bot.id}</h3>
                    <p className="text-xs text-slate-400">
                      {bot.token_pair
                        ? `Token: ${String(bot.token_pair).length > 14
                            ? `${String(bot.token_pair).slice(0,6)}…${String(bot.token_pair).slice(-4)}`
                            : String(bot.token_pair)
                          }`
                        : 'Automated Strategy'}
                    </p>
                    {Boolean(bot.parameters && (bot.parameters as BotParameters).pumpAction) && (
                      <p className="text-xs text-slate-500 mt-1">
                        Action: {(bot.parameters as BotParameters).pumpAction === 'buy' ? '🟢 Buy' : '🔴 Sell'}
                      </p>
                    )}
                  </div>
                </div>
                
                <div className="flex items-center gap-3">
                  <span
                    className={`px-4 py-2 rounded-full text-sm font-semibold border backdrop-blur-sm ${
                      bot.status === "running"
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/40 shadow-emerald-500/20"
                        : bot.status === "paused"
                        ? "bg-amber-500/20 text-amber-300 border-amber-400/40 shadow-amber-500/20"
                        : bot.status === "stopped"
                        ? "bg-red-500/20 text-red-300 border-red-400/40 shadow-red-500/20"
                        : bot.status === "completed"
                        ? "bg-green-500/20 text-green-300 border-green-400/40 shadow-green-500/20"
                        : "bg-slate-500/20 text-slate-300 border-slate-400/40"
                    }`}
                  >
                    {bot.status === "running" && "🟢"} 
                    {bot.status === "paused" && "🟡"} 
                    {bot.status === "stopped" && "🔴"} 
                    {bot.status === "completed" && "✅"} 
                    {bot.status.toUpperCase()}
                  </span>
                  
                  <button
                    aria-label="Remove bot"
                    title="Remove bot"
                    className="w-8 h-8 rounded-full bg-red-500/20 text-red-300 border border-red-400/30 hover:bg-red-500/30 hover:scale-110 transition-all duration-200 text-sm flex items-center justify-center backdrop-blur-sm"
                    onClick={async () => {
                      try {
                        if (bot.status === "completed") {
                          await fetch(`/api/twap/bots/${bot.id}`, { method: "DELETE" });
                          setBots(prev => prev.filter(b => b.id !== bot.id));
                          return;
                        }
                        setBots(prev => prev.filter(b => b.id !== bot.id));
                      } catch (e) {
                        console.error("Failed to remove bot:", e);
                      }
                    }}
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Progress Section */}
              <div className="mb-8">
                <div className="flex justify-between items-center mb-3">
                  <span className="text-sm font-semibold text-white">Execution Progress</span>
                  <span className="text-lg font-bold text-cyan-300">{pct.toFixed(1)}%</span>
                </div>
                
                <div className="relative w-full h-4 bg-slate-800/60 rounded-full overflow-hidden border border-slate-600/40 backdrop-blur-sm">
                  <div 
                    className={`h-full rounded-full transition-all duration-700 ${
                      bot.status === "running" ? "bg-gradient-to-r from-emerald-500 via-emerald-400 to-emerald-300" :
                      bot.status === "paused" ? "bg-gradient-to-r from-amber-500 via-amber-400 to-amber-300" :
                      bot.status === "stopped" ? "bg-gradient-to-r from-red-500 via-red-400 to-red-300" :
                      bot.status === "completed" ? "bg-gradient-to-r from-green-500 via-green-400 to-green-300" : 
                      "bg-gradient-to-r from-slate-500 via-slate-400 to-slate-300"
                    } ${bot.status === "running" ? "animate-pulse" : ""}`}
                    style={{ width: `${pct}%` }}
                  />
                  {bot.status === "running" && (
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-shimmer" />
                  )}
                </div>
                
                <div className="flex justify-between items-center mt-3 text-sm">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span className="text-slate-300 font-medium">Executed: {formatQuantity(executed)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-cyan-400" />
                    <span className="text-slate-300 font-medium">Total: {formatQuantity(total)}</span>
                  </div>
                </div>
              </div>

              {/* Bot Details Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
                {/* Bot ID */}
                <div className="p-4 rounded-xl bg-gradient-to-br from-slate-800/60 to-slate-700/60 border border-slate-600/40 backdrop-blur-sm hover:border-cyan-400/30 transition-all duration-300">
                  <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-1">Bot ID</div>
                  <div className="text-lg font-bold text-cyan-300">#{bot.id}</div>
                </div>

                {/* Token Pair */}
                <div className="p-4 rounded-xl bg-gradient-to-br from-slate-800/60 to-slate-700/60 border border-slate-600/40 backdrop-blur-sm hover:border-cyan-400/30 transition-all duration-300">
                  <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-1">Token</div>
                  <div className="text-sm font-bold text-cyan-300 truncate" title={bot.token_pair}>
                    {bot.token_pair ? bot.token_pair.slice(0, 8) + '...' : 'N/A'}
                  </div>
                </div>

                {/* Order Type */}
                <div className="p-4 rounded-xl bg-gradient-to-br from-slate-800/60 to-slate-700/60 border border-slate-600/40 backdrop-blur-sm hover:border-cyan-400/30 transition-all duration-300">
                  <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-1">Type</div>
                  <div className="text-sm font-bold text-cyan-300">
                    {bot.parameters?.orderType === 'twap' ? '📊 TWAP' : '⚡ Instant'}
                  </div>
                </div>

                {/* Custom intervals if available */}
                {(() => {
                  const intervals = Number((bot.parameters as Record<string, unknown> | undefined)?.["intervals"] ?? NaN);
                  const durationMinutes = Number((bot.parameters as Record<string, unknown> | undefined)?.["durationMinutes"] ?? NaN);
                  const hasCustom = Number.isFinite(intervals) && intervals > 0 && Number.isFinite(durationMinutes) && durationMinutes > 0;
                  return hasCustom ? (
                    <div className="p-4 rounded-xl bg-gradient-to-br from-slate-800/60 to-slate-700/60 border border-slate-600/40 backdrop-blur-sm hover:border-cyan-400/30 transition-all duration-300">
                      <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-1">Interval</div>
                      <div className="text-lg font-bold text-cyan-300">{durationMinutes}min</div>
                    </div>
                  ) : null;
                })()}
                
                {/* Created Date */}
                <div className="p-4 rounded-xl bg-gradient-to-br from-slate-800/60 to-slate-700/60 border border-slate-600/40 backdrop-blur-sm hover:border-cyan-400/30 transition-all duration-300">
                  <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-1">Created</div>
                  <div className="text-sm font-bold text-cyan-300">
                    {bot.created_at ? new Date(bot.created_at).toLocaleDateString() : 'N/A'}
                  </div>
                </div>
                
                {/* Updated Date */}
                <div className="p-4 rounded-xl bg-gradient-to-br from-slate-800/60 to-slate-700/60 border border-slate-600/40 backdrop-blur-sm hover:border-cyan-400/30 transition-all duration-300">
                  <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-1">Updated</div>
                  <div className="text-sm font-bold text-cyan-300">
                    {bot.updated_at ? new Date(bot.updated_at).toLocaleDateString() : 'N/A'}
                  </div>
                </div>
              </div>

              {/* Control Buttons */}
              <div className="flex gap-3 mb-6">
                <Button
                  className={`flex-1 h-12 font-semibold transition-all duration-300 rounded-xl transform active:scale-95 ${
                    bot.status === "running" || loadingStates[bot.id] === 'starting'
                      ? "bg-slate-700/50 text-slate-400 cursor-not-allowed border border-slate-600/30" 
                      : "bg-gradient-to-r from-emerald-500 to-emerald-400 hover:from-emerald-400 hover:to-emerald-300 text-white border border-emerald-400/50 shadow-lg hover:shadow-emerald-500/30 hover:scale-105 hover:shadow-xl cursor-pointer"
                  }`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    console.log(`[TWAP-DASHBOARD] Start button clicked for bot ${bot.id}, status: ${bot.status}`);
                    startBot(bot);
                  }}
                  disabled={bot.status === "running" || loadingStates[bot.id] === 'starting'}
                  title={bot.status === "running" ? "Bot is already running" : loadingStates[bot.id] === 'starting' ? "Starting bot..." : `Start bot #${bot.id}`}
                >
                  {loadingStates[bot.id] === 'starting' ? (
                    <div className="flex items-center gap-2 animate-pulse">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Starting...</span>
                    </div>
                  ) : bot.status === "running" ? (
                    "🟢 Running"
                  ) : (
                    <div className="flex items-center gap-2">
                      <span>🚀</span>
                      <span>Start Bot</span>
                    </div>
                  )}
                </Button>
                
                <Button
                  className={`flex-1 h-12 font-semibold transition-all duration-300 rounded-xl transform active:scale-95 ${
                    bot.status !== "running" || loadingStates[bot.id] === 'pausing'
                      ? "bg-slate-700/50 text-slate-400 cursor-not-allowed border border-slate-600/30" 
                      : "bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-white border border-amber-400/50 shadow-lg hover:shadow-amber-500/30 hover:scale-105 hover:shadow-xl cursor-pointer"
                  }`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    console.log(`[TWAP-DASHBOARD] Pause button clicked for bot ${bot.id}, status: ${bot.status}`);
                    pauseBot(bot);
                  }}
                  disabled={(bot.status !== "running") || loadingStates[bot.id] === 'pausing'}
                  title={bot.status !== "running" ? "Bot is not running" : loadingStates[bot.id] === 'pausing' ? "Pausing bot..." : `Pause bot #${bot.id}`}
                >
                  {loadingStates[bot.id] === 'pausing' ? (
                    <div className="flex items-center gap-2 animate-pulse">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Pausing...</span>
                    </div>
                  ) : bot.status === "paused" ? (
                    "⏸️ Paused"
                  ) : (
                    <div className="flex items-center gap-2">
                      <span>⏸️</span>
                      <span>Pause Bot</span>
                    </div>
                  )}
                </Button>
                
                <Button
                  className={`px-6 h-12 font-semibold transition-all duration-300 rounded-xl transform active:scale-95 ${
                    (loadingStates[bot.id] === 'resetting' || bot.status === 'completed')
                      ? "bg-slate-700/50 text-slate-400 cursor-not-allowed border border-slate-600/30"
                      : "bg-gradient-to-r from-red-500 to-red-400 hover:from-red-400 hover:to-red-300 text-white border border-red-400/50 shadow-lg hover:shadow-red-500/30 hover:scale-105 hover:shadow-xl cursor-pointer"
                  }`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    console.log(`[TWAP-DASHBOARD] Reset button clicked for bot ${bot.id}, status: ${bot.status}`);
                    resetBot(bot);
                  }}
                  disabled={loadingStates[bot.id] === 'resetting' || bot.status === 'completed'}
                  title={loadingStates[bot.id] === 'resetting' ? "Resetting bot..." : bot.status === "completed" ? "Reset disabled after completion" : `Reset bot #${bot.id}`}
                >
                  {loadingStates[bot.id] === 'resetting' ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    "🔄"
                  )}
                </Button>
              </div>
              
              {/* Powered by TokenBro branding */}
              <div className="flex items-center justify-center gap-2 pt-4 border-t border-slate-600/30">
                <div className="w-5 h-5 rounded-full bg-gradient-to-r from-cyan-500/20 to-blue-500/20 flex items-center justify-center border border-cyan-400/30">
                  <span className="text-xs">🤖</span>
                </div>
                <span className="text-sm text-slate-400 font-medium">Powered by TokenBro</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}