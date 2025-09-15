import { useEffect, useRef, useCallback, useState } from "react";

export type PumpPortalEvent =
  | { method: "newToken"; payload: Record<string, unknown> }
  | { method: "tokenTrade"; payload: Record<string, unknown> }
  | { method: "accountTrade"; payload: Record<string, unknown> }
  | { method: "migration"; payload: Record<string, unknown> };

type PumpPortalMessage = { method: string } & Record<string, unknown>;

export function usePumpPortal() {
  const wsRef = useRef<WebSocket | null>(null);
  const [events, setEvents] = useState<PumpPortalEvent[]>([]);

  // Initialize WebSocket connection
  const connect = useCallback(() => {
    if (wsRef.current) return;
    const ws = new WebSocket("wss://pumpportal.fun/api/data");
    ws.onopen = () => {
      console.log("[PumpPortal] Connected");
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as PumpPortalMessage;
        const { method, ...rest } = msg;
        if (
          method === "subscribeNewToken" ||
          method === "subscribeTokenTrade" ||
          method === "subscribeAccountTrade" ||
          method === "subscribeMigration"
        ) {
          // ignore subscription acknowledgements
          return;
        }
        const event: PumpPortalEvent = {
          method:
            method === "newToken"
              ? "newToken"
              : method === "tokenTrade"
              ? "tokenTrade"
              : method === "accountTrade"
              ? "accountTrade"
              : "migration",
          payload: rest as Record<string, unknown>,
        };
        setEvents((prev) => [...prev, event]);
      } catch (err) {
        console.error("[PumpPortal] Failed to parse message", err);
      }
    };
    ws.onerror = (err) => {
      console.error("[PumpPortal] WebSocket error", err);
    };
    ws.onclose = () => {
      console.log("[PumpPortal] Disconnected");
      wsRef.current = null;
    };
    wsRef.current = ws;
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    connect();
    return () => {
      wsRef.current?.close();
    };
  }, [connect]);

  // Generic subscribe/unsubscribe
  const send = useCallback((method: string, keys?: string[]) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const payload: { method: string; keys?: string[] } = { method };
    if (keys) payload.keys = keys;
    wsRef.current.send(JSON.stringify(payload));
  }, []);

  const subscribeNewToken = useCallback(() => {
    send("subscribeNewToken");
  }, [send]);

  const subscribeTokenTrade = useCallback((keys: string[]) => {
    send("subscribeTokenTrade", keys);
  }, [send]);

  const subscribeAccountTrade = useCallback((keys: string[]) => {
    send("subscribeAccountTrade", keys);
  }, [send]);

  const subscribeMigration = useCallback(() => {
    send("subscribeMigration");
  }, [send]);

  return {
    events,
    subscribeNewToken,
    subscribeTokenTrade,
    subscribeAccountTrade,
    subscribeMigration,
  };
}