import { NextRequest, NextResponse } from "next/server";
import { processOrderFromDeposit } from "@/lib/order-executor";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    console.log("[PROCESS] Request body:", body);
    const { transactionId } = body;
    if (!transactionId) {
      return NextResponse.json({ success: false, error: "Missing transactionId" }, { status: 400 });
    }
    console.log(`[PROCESS] processOrderFromDeposit for transactionId: ${transactionId} at ${new Date().toISOString()}`);
    const result = await processOrderFromDeposit(transactionId);
    console.log("[PROCESS] processOrderFromDeposit result:", result);
    if (!result.success) {
      console.error(`[PROCESS] Execution failed: ${result.error}`);
      return NextResponse.json({ success: false, error: result.error }, { status: 500 });
    }
    console.log(`[PROCESS] Execution succeeded with ${result.tradeResults?.length || 0} trade results`);
    // Log each trade result
    if (result.tradeResults) {
      result.tradeResults.forEach((trade, index) => {
        console.log(`[PROCESS] Trade ${index + 1}: txId=${trade.transactionId}, signature=${trade.txSignature}, amount=${trade.executedAmount}, price=${trade.price}`);
      });
    }
    return NextResponse.json({ success: true, tradeResults: result.tradeResults }, { status: 200 });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    console.error(`[PROCESS] Error: ${errMsg}`);
    return NextResponse.json({ success: false, error: errMsg }, { status: 500 });
  }
}