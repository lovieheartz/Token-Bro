import { NextRequest, NextResponse } from "next/server";
import { getOrderDB } from "@/lib/database";
import { processOrderFromDeposit } from "@/lib/order-executor";

export async function POST(request: NextRequest) {
  console.log(`[START-API] Received start request at ${new Date().toISOString()}`);
  
  // Validate request body
  let body;
  try {
    body = await request.json();
    console.log(`[START-API] Request body:`, body);
  } catch (e) {
    console.error(`[START-API] Invalid JSON body:`, e);
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }
  
  const id = parseInt(body.id, 10);
  if (isNaN(id)) {
    console.error(`[START-API] Invalid ID: ${body.id}`);
    return NextResponse.json({ success: false, error: "Missing or invalid id" }, { status: 400 });
  }

  const publicKey = body.publicKey;
  if (!publicKey || typeof publicKey !== "string") {
    console.error(`[START-API] Invalid publicKey: ${publicKey}`);
    return NextResponse.json({ success: false, error: "Missing or invalid publicKey" }, { status: 400 });
  }

  console.log(`[START-API] Starting execution for order ID: ${id}, publicKey: ${publicKey}`);

  const db = getOrderDB();
  const order = await db.getOrderById(id);
  if (!order) {
    console.error(`[START-API] Order not found: ${id}`);
    return NextResponse.json({ success: false, error: "Deposit record not found" }, { status: 400 });
  }
  
  console.log(`[START-API] Order found:`, {
    id: order.id,
    execution_state: order.execution_state,
    public_key: order.public_key,
    amount: order.amount,
    order_type: order.order_type
  });
  
  // Permission check: only depositor can start execution
  if (order.public_key !== publicKey) {
    console.error(`[START-API] Permission denied: order publicKey (${order.public_key}) != request publicKey (${publicKey})`);
    return NextResponse.json({ success: false, error: "Permission denied" }, { status: 403 });
  }

  // Only allow start when in 'ready' or 'paused'
  if (!["ready", "paused"].includes(order.execution_state)) {
    console.error(`[START-API] Invalid state for start: ${order.execution_state}`);
    return NextResponse.json(
      { success: false, error: "Order is not in a startable state", currentState: order.execution_state },
      { status: 409 }
    );
  }

  console.log(`[START-API] Transitioning order ${id} to executing state`);
  // Transition to executing
  await db.updateOrder(id, { execution_state: "executing", paused_at: undefined });

  // Update bot status to running
  const orderDetails = JSON.parse(order.details || "{}");
  const botId = orderDetails.botId;
  if (botId) {
    console.log(`[START-API] Updating bot ${botId} status to running`);
    const { getTwapBotDB } = await import("@/lib/database");
    const botDB = getTwapBotDB();
    await botDB.updateBotStatus(botId, "running");
  }

  console.log(`[START-API] Starting TWAP execution for order ${id}`);
  // Kick off TWAP execution logic
  const result = await processOrderFromDeposit(id);
  console.log(`[START-API] TWAP execution result:`, result);

  // Update order/bot state based on execution result
  if (result.success) {
    console.log(`[START-API] Marking order ${id} as completed`);
    await db.updateOrder(id, { execution_state: "completed", remaining_amount: 0 });
    if (botId) {
      console.log(`[START-API] Updating bot ${botId} status to completed`);
      const { getTwapBotDB } = await import("@/lib/database");
      const botDB = getTwapBotDB();
      await botDB.updateBotStatus(botId, "completed");
    }
  } else {
    console.error(`[START-API] Execution failed for order ${id}: ${result.error}`);
    await db.updateOrder(id, { execution_state: "paused" });
    if (botId) {
      console.log(`[START-API] Updating bot ${botId} status to paused due to failure`);
      const { getTwapBotDB } = await import("@/lib/database");
      const botDB = getTwapBotDB();
      await botDB.updateBotStatus(botId, "paused");
    }
    return NextResponse.json({ success: false, error: result.error }, { status: 500 });
  }

  console.log(`[START-API] Start request completed successfully for order ${id}`);
  return NextResponse.json({ success: true, message: "Execution started", tradeResults: result.tradeResults }, { status: 200 });
}