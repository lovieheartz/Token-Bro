import { NextRequest, NextResponse } from "next/server";
import { Connection, clusterApiUrl, PublicKey, ParsedAccountData } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";

export async function POST(request: NextRequest) {
  try {
    const { publicKey } = await request.json();
    // Use CORS-enabled RPC endpoint or override via NEXT_PUBLIC_SOLANA_RPC_URL
    const rpcEndpoint = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || clusterApiUrl("mainnet-beta");
    const connection = new Connection(rpcEndpoint);
    const accounts = await connection.getParsedTokenAccountsByOwner(
      new PublicKey(publicKey),
      { programId: TOKEN_PROGRAM_ID }
    );
    const tokens = accounts.value
      .map(({ account }) => {
        const data = account.data as ParsedAccountData;
        const info = data.parsed["info"] as { tokenAmount: { uiAmount: number }; mint: string };
        const amount = info.tokenAmount.uiAmount;
        const mint = info.mint;
        if (amount && amount > 0) {
          return { symbol: mint, address: mint, amount };
        }
        return null;
      })
      .filter((t): t is { symbol: string; address: string; amount: number } => t !== null);
    // Include native SOL at the front
    const allTokens = [{ symbol: "SOL", address: "SOL" }, ...tokens];
    return NextResponse.json({ tokens: allTokens });
  } catch (error) {
    console.error("Failed to fetch wallet tokens:", error);
    return NextResponse.json(
      { tokens: [], error: (error as Error).message || "Unknown error" },
      { status: 500 }
    );
  }
}