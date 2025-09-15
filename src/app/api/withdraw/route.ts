import { NextRequest, NextResponse } from "next/server";
import { Connection, SystemProgram, Transaction, PublicKey, LAMPORTS_PER_SOL, clusterApiUrl } from "@solana/web3.js";
import { loadTradeWalletKeypair } from "@/lib/utils";

const tradeKeypair = loadTradeWalletKeypair();
const connection = new Connection(
  process.env.SOLANA_RPC_URL || clusterApiUrl("mainnet-beta"),
  "confirmed"
);

export async function POST(request: NextRequest) {
  const { publicKey, amount } = await request.json();
  if (!publicKey || amount == null) {
    return NextResponse.json(
      { success: false, error: "publicKey and amount are required" },
      { status: 400 }
    );
  }

  // Convert amount in tokens to lamports for SOL withdrawal
  const lamports = Math.floor(amount * LAMPORTS_PER_SOL);
  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: tradeKeypair.publicKey,
      toPubkey: new PublicKey(publicKey),
      lamports,
    })
  );
  tx.feePayer = tradeKeypair.publicKey;
  const { blockhash } = await connection.getLatestBlockhash();
  tx.recentBlockhash = blockhash;

  tx.sign(tradeKeypair);
  const txid = await connection.sendRawTransaction(tx.serialize());
  await connection.confirmTransaction(txid);

  return NextResponse.json({ success: true, txid });
}