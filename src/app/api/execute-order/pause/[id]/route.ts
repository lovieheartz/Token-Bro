import { NextRequest, NextResponse } from "next/server";
import { getOrderDB } from "@/lib/database";

export async function POST(request: NextRequest) {
  console.log(`[PAUSE-API] Received pause request at ${new Date().toISOString()}`);
  
  // Validate request body
  let body;
  try {
    body = await request.json();
    console.log(`[PAUSE-API] Request body:`, body);
  } catch (e) {
    console.error(`[PAUSE-API] Invalid JSON body:`, e);
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }
  
  const id = parseInt(body.id, 10);
  if (isNaN(id)) {
    console.error(`[PAUSE-API] Invalid ID: ${body.id}`);
    return NextResponse.json({ success: false, error: "Missing or invalid id" }, { status: 400 });
  }

  const publicKey = body.publicKey;
  if (!publicKey || typeof publicKey !== "string") {
    console.error(`[PAUSE-API] Invalid publicKey: ${publicKey}`);
    return NextResponse.json({ success: false, error: "Missing or invalid publicKey" }, { status: 400 });
  }

  console.log(`[PAUSE-API] Pausing execution for order ID: ${id}, publicKey: ${publicKey}`);

  const db = getOrderDB();
  const order = await db.getOrderById(id);
  if (!order) {
    console.error(`[PAUSE-API] Order not found: ${id}`);
    return NextResponse.json({ success: false, error: "Deposit record not found" }, { status: 400 });
  }
  
  console.log(`[PAUSE-API] Order found:`, {
    id: order.id,
    execution_state: order.execution_state,
    public_key: order.public_key,
    amount: order.amount
  });
  
  // Permission check: only depositor can pause execution
  if (order.public_key !== publicKey) {
    console.error(`[PAUSE-API] Permission denied: order publicKey (${order.public_key}) != request publicKey (${publicKey})`);
    return NextResponse.json({ success: false, error: "Permission denied" }, { status: 403 });
  }

  if (order.execution_state !== "executing") {
    console.error(`[PAUSE-API] Invalid state for pause: ${order.execution_state}`);
    return NextResponse.json(
      { success: false, error: "Order not executing", currentState: order.execution_state },
      { status: 409 }
    );
  }

  const pausedAt = new Date().toISOString();
  console.log(`[PAUSE-API] Pausing order ${id} at ${pausedAt}`);
  await db.updateOrder(id, { execution_state: "paused", paused_at: pausedAt });

  // Update bot status to paused
  const orderDetails = JSON.parse(order.details || "{}");
  const botId = orderDetails.botId;
  if (botId) {
    console.log(`[PAUSE-API] Updating bot ${botId} status to paused`);
    const { getTwapBotDB } = await import("@/lib/database");
    const botDB = getTwapBotDB();
    await botDB.updateBotStatus(botId, "paused");
  }

  console.log(`[PAUSE-API] Order ${id} paused successfully`);
  return NextResponse.json(
    { success: true, message: "Execution paused", pausedAt },
    { status: 200 }
  );
}