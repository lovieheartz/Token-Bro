"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export function Hero() {
  const [successRate, setSuccessRate] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/analytics");
        if (!res.ok) return;
        const data = await res.json();
        const rate =
          typeof data?.successRate?.rate === "number"
            ? data.successRate.rate.toFixed(1)
            : null;
        setSuccessRate(rate);
      } catch {
        // ignore metrics errors in hero
      }
    })();
  }, []);

  return (
    <section className="relative overflow-hidden">
      {/* Enhanced TRON-style background */}
      <div className="absolute inset-0 -z-0">
        <div className="absolute inset-0 bg-gradient-to-br from-[#0a0f1c] to-[#121735]" />
        <svg className="absolute inset-0 w-full h-full opacity-30" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#00e6ff22" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
        </svg>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,230,255,0.12),transparent_60%)]" />
      </div>
      
      <div className="container mx-auto max-w-7xl px-6 py-12 md:py-20 relative min-h-[calc(100vh-4rem)] flex items-center justify-center">
        <div className="flex flex-col items-center w-full">
          <div className="space-y-6 max-w-3xl mx-auto text-center">
            <div className="mx-auto inline-flex items-center justify-center gap-2 rounded-full border border-cyan-500/30 bg-[#0d1428]/60 px-3 py-1 text-xs text-slate-300 backdrop-blur">
              <span className="h-2 w-2 rounded-full bg-emerald-500 pulse-glow" />
              Live on Solana mainnet
            </div>
            <h1 className="text-4xl md:text-6xl font-bold leading-tight tracking-tight gradient-text">
              Execute pro-grade trades with TWAP & VWAP strategies
            </h1>
            <p className="text-slate-300 text-base md:text-lg">
              Modern Web3 trading UI built for speed, clarity and trust. Connect Phantom, subscribe in SOL, and deploy strategies with confidence.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href="#trade"
                className="inline-flex h-11 items-center justify-center rounded-md bg-cyan-400 text-[#0a0f1c] px-5 text-sm font-medium hover:bg-cyan-300 transition-all duration-200 tron-glow"
              >
                Start Trading
              </Link>
              <Link
                href="#analytics"
                className="inline-flex h-11 items-center justify-center rounded-md border border-cyan-400/60 bg-cyan-400/10 px-5 text-sm font-medium text-cyan-200 hover:bg-cyan-400/20 transition-all duration-200"
              >
                View Analytics
              </Link>
            </div>
            <div className="cyber-card tron-glow grid grid-cols-2 md:grid-cols-3 gap-6 rounded-xl border border-cyan-500/20 p-6 mt-8 text-center place-items-center mx-auto w-full max-w-2xl">
              <div>
                <div className="text-2xl font-semibold text-cyan-200">
                  {successRate ?? "--"}{successRate ? "%" : ""}
                </div>
                <div className="text-xs text-slate-400">Success Rate</div>
              </div>
              <div>
                <div className="text-2xl font-semibold text-cyan-200">0.01</div>
                <div className="text-xs text-slate-400">SOL / month</div>
              </div>
              <div>
                <div className="text-2xl font-semibold text-cyan-200">3</div>
                <div className="text-xs text-slate-400">Strategies</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}