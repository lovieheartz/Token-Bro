import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TokenBro - Advanced Solana Trading Suite",
  description: "Professional TWAP & VWAP trading bot for Solana. Execute pro-grade trades with advanced strategies, real-time analytics, and institutional-grade precision.",
  icons: {
    icon: [
      { url: "/tokenbro-enhanced.svg", type: "image/svg+xml" },
      { url: "/tokenbro-icon.svg", sizes: "32x32", type: "image/svg+xml" }
    ],
    apple: "/tokenbro-enhanced.svg",
    shortcut: "/tokenbro-enhanced.svg"
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased dark`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
