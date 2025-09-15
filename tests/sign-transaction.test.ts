import { expect } from "chai";
import { Connection, SystemProgram, Transaction } from "@solana/web3.js";
import { signAndSendTransaction } from "@/lib/order-executor";
import { loadTradeWalletKeypair } from "@/lib/utils";

describe("signAndSendTransaction Integration Test", function () {
  this.timeout(60000);

  it("should deserialize, sign and send a legacy or versioned transaction without error", async () => {
    // Connect to local validator or mainnet RPC if available
    const connection = new Connection(process.env.SOLANA_RPC_URL || "http://localhost:8899", "confirmed");

    // Load the server trade wallet
    const tradeKeypair = loadTradeWalletKeypair();

    // Build a simple transfer transaction from trade wallet to itself
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: tradeKeypair.publicKey,
        toPubkey: tradeKeypair.publicKey,
        lamports: 1
      })
    );
    tx.feePayer = tradeKeypair.publicKey;
    const { blockhash } = await connection.getLatestBlockhash();
    tx.recentBlockhash = blockhash;

    // Serialize without signing (raw base64)
    const rawBytes = tx.serialize({ requireAllSignatures: false });
    const rawBase64 = rawBytes.toString("base64");

    // Invoke the utility under test
    const txid = await signAndSendTransaction(rawBase64);

    // Validate a transaction signature was returned
    expect(txid).to.be.a("string").and.have.length.greaterThan(0);
    console.log("Integration test transaction signature:", txid);
  });
});