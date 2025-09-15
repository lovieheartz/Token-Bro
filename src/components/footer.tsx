import Link from "next/link";
import Image from "next/image";

export function Footer() {
  return (
    <footer className="relative border-t border-cyan-500/30 bg-gradient-to-b from-[#0d1428]/80 to-[#0a0f1c]/95 backdrop-blur-xl">
      {/* Animated background elements */}
      <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/5 via-transparent to-blue-500/5 opacity-50" />
      <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-cyan-500/60 to-transparent" />
      
      <div className="container mx-auto max-w-7xl px-6 py-12 relative">
        <div className="grid md:grid-cols-4 gap-8">
          {/* Brand Section */}
          <div className="md:col-span-2 space-y-4">
            <div className="flex items-center gap-3">
              <div className="relative w-8 h-8 flex items-center justify-center">
                <div className="absolute inset-0 w-8 h-8 rounded-lg bg-cyan-400/10 animate-pulse" />
                <Image
                  src="/tokenbro-enhanced.svg"
                  alt="TokenBro Logo"
                  width={24}
                  height={24}
                  className="w-6 h-6 relative z-10"
                />
              </div>
              <div>
                <h3 className="text-xl font-bold bg-gradient-to-r from-cyan-300 to-blue-300 bg-clip-text text-transparent">
                  TokenBro
                </h3>
                <p className="text-xs text-slate-400 uppercase tracking-wider">Advanced Trading Suite</p>
              </div>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed max-w-md">
              Modern Web3 trading UI built for speed, clarity and trust. Connect Phantom, subscribe in SOL, and deploy strategies with confidence.
            </p>
            
            {/* Social Links */}
            <div className="flex items-center gap-4 pt-2">
              <Link
                href="https://github.com/"
                target="_blank"
                rel="noreferrer"
                className="p-2 rounded-lg bg-[#111830] border border-cyan-500/20 text-slate-400 hover:text-cyan-300 hover:border-cyan-400/50 transition-all duration-300 group"
              >
                <span className="text-sm">GitHub</span>
              </Link>
              <Link
                href="https://x.com/"
                target="_blank"
                rel="noreferrer"
                className="p-2 rounded-lg bg-[#111830] border border-cyan-500/20 text-slate-400 hover:text-cyan-300 hover:border-cyan-400/50 transition-all duration-300 group"
              >
                <span className="text-sm">Twitter</span>
              </Link>
              <Link
                href="https://discord.gg/"
                target="_blank"
                rel="noreferrer"
                className="p-2 rounded-lg bg-[#111830] border border-cyan-500/20 text-slate-400 hover:text-cyan-300 hover:border-cyan-400/50 transition-all duration-300 group"
              >
                <span className="text-sm">Discord</span>
              </Link>
            </div>
          </div>

          {/* Quick Links */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold text-cyan-300 uppercase tracking-wider">Platform</h4>
            <nav className="space-y-2">
              <Link href="#trade" className="block text-sm text-slate-400 hover:text-cyan-300 transition-colors">
                Trading
              </Link>
              <Link href="#analytics" className="block text-sm text-slate-400 hover:text-cyan-300 transition-colors">
                Analytics
              </Link>
              <Link href="#" className="block text-sm text-slate-400 hover:text-cyan-300 transition-colors">
                Documentation
              </Link>
              <Link href="#" className="block text-sm text-slate-400 hover:text-cyan-300 transition-colors">
                API
              </Link>
            </nav>
          </div>

          {/* Legal & Support */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold text-cyan-300 uppercase tracking-wider">Support</h4>
            <nav className="space-y-2">
              <Link href="#" className="block text-sm text-slate-400 hover:text-cyan-300 transition-colors">
                Help Center
              </Link>
              <Link href="#" className="block text-sm text-slate-400 hover:text-cyan-300 transition-colors">
                Terms of Service
              </Link>
              <Link href="#" className="block text-sm text-slate-400 hover:text-cyan-300 transition-colors">
                Privacy Policy
              </Link>
              <Link href="#" className="block text-sm text-slate-400 hover:text-cyan-300 transition-colors">
                Contact
              </Link>
            </nav>
          </div>
        </div>

        {/* Bottom Section */}
        <div className="mt-12 pt-8 border-t border-cyan-500/20">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="text-xs text-slate-500">
              &copy; {new Date().getFullYear()} TokenBro. Built for Solana traders. All rights reserved.
            </div>
            
            {/* Network Status */}
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs text-emerald-300 font-medium">Solana Mainnet</span>
              </div>
              <div className="text-xs text-slate-500">
                Version 2.0.1
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {/* Bottom glow effect */}
      <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-96 h-px bg-gradient-to-r from-transparent via-cyan-500/50 to-transparent" />
    </footer>
  );
}