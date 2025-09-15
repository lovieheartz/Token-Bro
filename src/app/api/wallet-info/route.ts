import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";

const connection = new Connection(
  process.env.SOLANA_RPC_URL || "https://solana-api.projectserum.com",
  "confirmed"
);

const TOKENS = {
  SOL: { mint: "So11111111111111111111111111111111111111112", decimals: 9 },
  USDC: { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 },
  USDT: { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", decimals: 6 },
  RAY: { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", decimals: 6 },
};

export async function POST(request: NextRequest) {
  try {
    const { publicKey } = await request.json();
    
    if (!publicKey) {
      return NextResponse.json(
        { error: "No public key provided" },
        { status: 400 }
      );
    }
    
    console.log("[WALLET] Fetching wallet info for:", publicKey);
    
    const balance = await connection.getBalance(new PublicKey(publicKey));
    const result = {
      walletAddress: publicKey,
      balance: (balance / LAMPORTS_PER_SOL).toFixed(4),
      tokens: Object.keys(TOKENS),
    };
    
    console.log("[WALLET] Wallet info response:", result);
    return NextResponse.json(result);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error("[WALLET] Error:", errorMessage);
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}