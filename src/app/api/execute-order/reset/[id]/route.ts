import { NextRequest, NextResponse } from "next/server";
import { getOrderDB } from "@/lib/database";
import { PaymentProcessor } from "@/lib/payment";
import { PublicKey } from "@solana/web3.js";

export async function POST(request: NextRequest) {
  console.log(`[RESET-API] Received reset request at ${new Date().toISOString()}`);
  
  // Validate request body
  let body;
  try {
    body = await request.json();
    console.log(`[RESET-API] Request body:`, body);
  } catch (e) {
    console.error(`[RESET-API] Invalid JSON body:`, e);
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }
  
  const id = parseInt(body.id, 10);
  if (isNaN(id)) {
    console.error(`[RESET-API] Invalid ID: ${body.id}`);
    return NextResponse.json({ success: false, error: "Missing or invalid id" }, { status: 400 });
  }

  console.log(`[RESET-API] Resetting transaction ID: ${id}`);

  const publicKey = body.publicKey;
  if (!publicKey || typeof publicKey !== "string") {
    console.error(`[RESET-API] Invalid publicKey: ${publicKey}`);
    return NextResponse.json({ success: false, error: "Missing or invalid publicKey" }, { status: 400 });
  }

  console.log(`[RESET-API] Resetting execution for order ID: ${id}, publicKey: ${publicKey}`);

  const db = getOrderDB();
  const order = await db.getOrderById(id);
  if (!order) {
    console.error(`[RESET-API] Order not found: ${id}`);
    return NextResponse.json({ success: false, error: "Deposit record not found" }, { status: 400 });
  }
  
  console.log(`[RESET-API] Order found:`, {
    id: order.id,
    execution_state: order.execution_state,
    public_key: order.public_key,
    amount: order.amount,
    remaining_amount: order.remaining_amount
  });
  
  // Permission check: only depositor can reset execution
  if (order.public_key !== publicKey) {
    console.error(`[RESET-API] Permission denied: order publicKey (${order.public_key}) != request publicKey (${publicKey})`);
    return NextResponse.json({ success: false, error: "Permission denied" }, { status: 403 });
  }

  if (order.execution_state === "completed") {
    console.error(`[RESET-API] Invalid state for reset: ${order.execution_state}`);
    return NextResponse.json(
      { success: false, error: "Order cannot be reset in its current state", currentState: order.execution_state },
      { status: 409 }
    );
  }

  try {
    const totalAmount = typeof order.amount === 'string'
      ? parseFloat(order.amount)
      : order.amount;
    const executedAmount = typeof order.executed_amount === 'string'
      ? parseFloat(order.executed_amount)
      : (order.executed_amount || 0);
    const remainingAmount = totalAmount - executedAmount;
    const orderDetails = JSON.parse(order.details || "{}");
    
    console.log(`[RESET-API] Refunding ${remainingAmount} of original token to ${order.public_key}`);
    console.log(`[RESET-API] Order details:`, orderDetails);

    let refundSignature: string;
    
    // Determine if we need to refund SOL or SPL token based on original deposit
    if (orderDetails.denominatedInSol === true || orderDetails.inputToken === 'SOL') {
      // Refund SOL
      console.log(`[RESET-API] Refunding ${remainingAmount} SOL`);
      const paymentProcessor = new PaymentProcessor();
      const refundResult = await paymentProcessor.refundSOL(
        new PublicKey(order.public_key),
        remainingAmount
      );

      if (!refundResult.success) {
        console.error(`[RESET-API] Refund failed: ${refundResult.error}`);
        return NextResponse.json(
          { error: `Refund failed: ${refundResult.error}` },
          { status: 500 }
        );
      }
      
      if (!refundResult.txId) {
        console.error(`[RESET-API] Refund succeeded but no txId returned`);
        return NextResponse.json(
          { error: "Refund succeeded but no transaction ID returned" },
          { status: 500 }
        );
      }
      
      refundSignature = refundResult.txId;
    } else {
      // Refund SPL token
      const tokenMint = orderDetails.inputToken || orderDetails.pumpUrl?.match(/\/coin\/([^\/]+)/)?.[1];
      if (!tokenMint) {
        throw new Error("Cannot determine token mint for refund");
      }
      
      console.log(`[RESET-API] Refunding ${remainingAmount} of token ${tokenMint}`);
      
      // Import required modules for SPL token transfer
      const {
        Connection,
        PublicKey,
        Transaction
      } = await import("@solana/web3.js");
      const { 
        getAssociatedTokenAddress, 
        createTransferInstruction,
        getAccount
      } = await import("@solana/spl-token");
      
      const connection = new Connection(process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com", "confirmed");
      
      // Get trade wallet keypair
      const { loadTradeWalletKeypair } = await import("@/lib/utils");
      const tradeKeypair = loadTradeWalletKeypair();
      
      const mintKey = new PublicKey(tokenMint);
      const userPublicKey = new PublicKey(order.public_key);
      
      // Get associated token addresses
      const serverATA = await getAssociatedTokenAddress(mintKey, tradeKeypair.publicKey);
      const userATA = await getAssociatedTokenAddress(mintKey, userPublicKey);
      
      // Check if server has enough tokens
      try {
        const serverAccount = await getAccount(connection, serverATA);
        const tokenUnits = Math.floor(remainingAmount * Math.pow(10, 6)); // Assuming 6 decimals for most tokens
        
        if (Number(serverAccount.amount) < tokenUnits) {
          throw new Error(`Insufficient token balance. Server has ${Number(serverAccount.amount)}, trying to refund ${tokenUnits}`);
        }
        
        // Create transfer transaction
        const refundTx = new Transaction().add(
          createTransferInstruction(
            serverATA,
            userATA,
            tradeKeypair.publicKey,
            tokenUnits
          )
        );
        
        refundTx.feePayer = tradeKeypair.publicKey;
        refundTx.recentBlockhash = (await connection.getRecentBlockhash()).blockhash;
        refundTx.sign(tradeKeypair);
        
        refundSignature = await connection.sendRawTransaction(refundTx.serialize());
        await connection.confirmTransaction(refundSignature);
        
        console.log(`[RESET-API] SPL token refund successful, txId: ${refundSignature}`);
      } catch (error) {
        console.error(`[RESET-API] SPL token refund failed:`, error);
        throw new Error(`SPL token refund failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    await db.updateOrder(id, {
      execution_state: "stopped",
      remaining_amount: 0,
      refund_tx_id: refundSignature
    });

    // Update bot status to stopped
    const botId = orderDetails.botId;
    if (botId) {
      console.log(`[RESET-API] Updating bot ${botId} status to stopped`);
      const { getTwapBotDB } = await import("@/lib/database");
      const botDB = getTwapBotDB();
      await botDB.updateBotStatus(botId, "stopped");
    }

    console.log(`[RESET-API] Order ${id} reset successfully`);
    return NextResponse.json(
      { 
        success: true, 
        message: "Execution reset", 
        returnedAmount: remainingAmount,
        returnedToken: orderDetails.denominatedInSol === true || orderDetails.inputToken === 'SOL' ? 'SOL' : orderDetails.inputToken,
        refundTxId: refundSignature
      },
      { status: 200 }
    );
  } catch (error) {
    console.error(`[RESET-API] Error resetting transaction ${id}:`, error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}