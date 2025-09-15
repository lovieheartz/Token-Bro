import { NextRequest, NextResponse } from "next/server";
import { getOrderDB } from "@/lib/database";
import { signAndSendTransaction } from "@/lib/order-executor";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { transactionId, signedTransaction } = body;
    if (!transactionId) {
      return NextResponse.json({ success: false, error: "Missing transactionId" }, { status: 400 });
    }
    const db = getOrderDB();
    const order = await db.getOrderById(transactionId);
    if (!order) {
      return NextResponse.json({ success: false, error: "Order record not found" }, { status: 404 });
    }
    // Raw signed transaction for retry
    const rawTx = signedTransaction;
    if (!rawTx) {
      return NextResponse.json({ success: false, error: "Missing signedTransaction for retry" }, { status: 400 });
    }
    // Sign and send the transaction on-chain
    const txSignature = await signAndSendTransaction(rawTx);
    // Update order record with retry status
    await db.updateOrder(transactionId, {
      status: "retried",
      tx_id: txSignature,
      details: `Transaction retried (${txSignature})`
    });
    return NextResponse.json({ success: true, txSignature }, { status: 200 });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}