import { useCallback, useEffect, useRef, useState } from "react";
import { usePumpPortal } from "@/lib/pumpportal";

export interface TWAPParams {
  publicKey: string;
  pumpUrl: string;
  pumpAction: string;
  spread: number;           // desired bid-ask spread as percent (e.g. 1 for 1%)
  dailyAllocation: number;  // total quantity to trade per day
}

export type TWAPStatus = "idle" | "running" | "paused" | "completed";

type AccountTradePayload = { traderPublicKey?: string; requestedAmount?: number; filledAmount?: number };
type TokenTradePayload = { bid?: number; bestBid?: number; ask?: number; bestAsk?: number };

/**
 * useTWAPEngine
 * Controls TWAP market-making logic for PumpFun tokens.
 * Subscribes to PumpPortal events and executes slices when spread threshold met.
 */
export function useTWAPEngine({
  publicKey,
  pumpUrl,
  pumpAction,
  spread,
  dailyAllocation,
}: TWAPParams) {
  const { events, subscribeNewToken, subscribeTokenTrade } = usePumpPortal();
  const wsSubscribed = useRef(false);
  const [status, setStatus] = useState<TWAPStatus>("idle");
  const [executed, setExecuted] = useState(0);
  const [fillRates, setFillRates] = useState<number[]>([]);

  // Subscribe once when starting
  useEffect(() => {
    if (status === "running" && !wsSubscribed.current) {
      subscribeNewToken();
      subscribeTokenTrade([pumpUrl]);
      wsSubscribed.current = true;
      console.log("[TWAP] Subscribed to newToken and tokenTrade for", pumpUrl);
      console.log("[TWAP SCHEDULER] Started at", new Date().toISOString());
    }
  }, [status, subscribeNewToken, subscribeTokenTrade, pumpUrl]);

  // Execute a single trade slice
  const executeSlice = useCallback(async () => {
    if (executed >= dailyAllocation) {
      console.log("[TWAP] Allocation complete, marking completed");
      setStatus("completed");
      return;
    }
    const remaining = dailyAllocation - executed;
    const avgRate = fillRates.length
      ? fillRates.reduce((sum, r) => sum + r, 0) / fillRates.length
      : 1;
    const sliceSize = remaining * avgRate; // dynamic slice based on expected fill rate
    console.log(`[TWAP] executeSlice: sliceSize=${sliceSize}, executed=${executed}, remaining=${remaining}`);
    try {
      const res = await fetch("/api/execute-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tradingSource: "pumpfun",
          pumpUrl,
          pumpAction,
          amount: sliceSize,
          denominatedInSol: true,
          publicKey,
        }),
      });
      console.log("[TWAP] slice API status", res.status);
      if (res.ok) {
        setExecuted((prev) => {
          const updated = prev + sliceSize;
          console.log("[TWAP] slice executed, new executed =", updated);
          return updated;
        });
      } else {
        console.error("[TWAP] slice API error", await res.text());
      }
    } catch (error) {
      console.error("[TWAP] slice execution error", error);
    }
  }, [dailyAllocation, executed, pumpUrl, pumpAction, publicKey, fillRates]);

  // Monitor pumpportal events
  useEffect(() => {
    if (status !== "running") return;
    for (const ev of events) {
      if (ev.method === "accountTrade") {
        const p = ev.payload as AccountTradePayload;
        if (
          p.traderPublicKey === publicKey &&
          typeof p.requestedAmount === "number" &&
          typeof p.filledAmount === "number"
        ) {
          const rate = p.filledAmount / p.requestedAmount;
          setFillRates((prev) => [...prev.slice(-9), rate]);
          console.log("[TWAP] accountTrade fill rate recorded", rate);
        }
      }
      console.log("[TWAP] event received", ev.method, ev.payload);
      if (ev.method === "tokenTrade") {
        const p = ev.payload as TokenTradePayload;
        const bb = typeof p.bid === "number" ? p.bid : (typeof p.bestBid === "number" ? p.bestBid : undefined);
        const ba = typeof p.ask === "number" ? p.ask : (typeof p.bestAsk === "number" ? p.bestAsk : undefined);
        if (typeof bb === "number" && typeof ba === "number" && bb > 0 && ba > 0) {
          const currentSpread = ((ba - bb) / ((ba + bb) / 2)) * 100;
          console.log(`[TWAP] currentSpread=${currentSpread.toFixed(2)}%, threshold=${spread}%`);
          if (currentSpread >= spread) {
            console.log("[TWAP] threshold met, executing slice");
            console.log("[TWAP EXECUTE] Triggering slice execution at", new Date().toISOString());
            executeSlice();
          }
        }
      }
    }
  }, [events, status, spread, executeSlice, publicKey]);

  const start = useCallback(() => {
    setExecuted(0);
    setStatus("running");
  }, []);

  const pause = useCallback(() => {
    setStatus("paused");
  }, []);

  const resume = useCallback(() => {
    if (status === "paused") {
      setStatus("running");
    }
  }, [status]);

  const reset = useCallback(() => {
    const remaining = dailyAllocation - executed;
    if (remaining > 0) {
      fetch("/api/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicKey, amount: remaining })
      })
        .then(res => res.json())
        .then(data => console.log("[TWAP] Withdraw executed:", data))
        .catch(err => console.error("[TWAP] Withdraw error:", err));
    }
    setStatus("idle");
    setExecuted(0);
    wsSubscribed.current = false;
  }, [dailyAllocation, executed, publicKey]);

  return {
    status,
    executed,
    start,
    pause,
    resume,
    reset,
  };
}