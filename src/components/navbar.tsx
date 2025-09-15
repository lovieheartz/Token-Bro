"use client";

import Link from "next/link";
import Image from "next/image";

interface NavbarProps {
  rightSlot?: React.ReactNode;
}

export function Navbar({ rightSlot }: NavbarProps) {
  return (
    <header className="sticky top-0 z-50 bg-[#10172d]/95 backdrop-blur-xl border-b border-cyan-500/30 shadow-2xl">
      {/* Animated background gradient */}
      <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/5 via-transparent to-blue-500/5 animate-pulse" />
      
      <div className="container mx-auto max-w-7xl px-6 h-20 flex items-center justify-between relative">
        <Link href="/" className="flex items-center gap-4 group">
          <div className="relative">
            {/* Background glow effect */}
            <div className="absolute inset-0 w-10 h-10 rounded-lg bg-cyan-400/10 animate-pulse" />
            <div className="absolute inset-0 w-10 h-10 rounded-lg bg-cyan-400/5 animate-ping" />
            
            {/* Logo */}
            <div className="relative w-10 h-10 flex items-center justify-center">
              <Image
                src="/tokenbro-enhanced.svg"
                alt="TokenBro Logo"
                width={32}
                height={32}
                className="w-8 h-8 group-hover:scale-110 transition-transform duration-300"
                priority
              />
            </div>
          </div>
          
          <div className="flex flex-col">
            <span className="text-2xl font-bold bg-gradient-to-r from-cyan-300 via-cyan-200 to-blue-300 bg-clip-text text-transparent tracking-wide group-hover:from-cyan-200 group-hover:to-blue-200 transition-all duration-300">
              TokenBro
            </span>
            <span className="text-xs text-slate-400 tracking-wider uppercase group-hover:text-slate-300 transition-colors duration-300">
              Advanced Trading Suite
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-8 text-sm">
          <Link
            href="#trade"
            className="relative px-4 py-2 text-slate-200 hover:text-cyan-300 transition-all duration-300 group"
          >
            <span className="relative z-10">Trade</span>
            <div className="absolute inset-0 rounded-lg bg-cyan-400/0 group-hover:bg-cyan-400/10 transition-all duration-300" />
            <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-0 h-0.5 bg-cyan-400 group-hover:w-full transition-all duration-300" />
          </Link>
          <Link
            href="#analytics"
            className="relative px-4 py-2 text-slate-200 hover:text-cyan-300 transition-all duration-300 group"
          >
            <span className="relative z-10">Analytics</span>
            <div className="absolute inset-0 rounded-lg bg-cyan-400/0 group-hover:bg-cyan-400/10 transition-all duration-300" />
            <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-0 h-0.5 bg-cyan-400 group-hover:w-full transition-all duration-300" />
          </Link>
          <Link
            href="https://github.com/"
            target="_blank"
            rel="noreferrer"
            className="relative px-4 py-2 text-slate-200 hover:text-cyan-300 transition-all duration-300 group"
          >
            <span className="relative z-10">Docs</span>
            <div className="absolute inset-0 rounded-lg bg-cyan-400/0 group-hover:bg-cyan-400/10 transition-all duration-300" />
            <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-0 h-0.5 bg-cyan-400 group-hover:w-full transition-all duration-300" />
          </Link>
          
          {/* Live status indicator */}
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30">
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs text-emerald-300 font-medium">LIVE</span>
          </div>
        </nav>

        <div className="flex items-center gap-3">
          {rightSlot}
        </div>
      </div>
      
      {/* Bottom border with animated gradient */}
      <div className="h-px bg-gradient-to-r from-transparent via-cyan-500/50 to-transparent" />
    </header>
  );
}