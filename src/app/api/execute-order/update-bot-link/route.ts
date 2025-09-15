import { NextRequest, NextResponse } from "next/server";
import { getOrderDB } from "@/lib/database";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { orderId, botId } = body;
    
    if (!orderId || !botId) {
      return NextResponse.json(
        { error: "orderId and botId are required" },
        { status: 400 }
      );
    }
    
    console.log(`[UPDATE-BOT-LINK] Linking botId: ${botId} to orderId: ${orderId}`);
    
    const db = getOrderDB();
    const order = await db.getOrderById(orderId);
    
    if (!order) {
      return NextResponse.json(
        { error: "Order not found" },
        { status: 404 }
      );
    }
    
    // Parse existing details and add botId
    let details;
    try {
      details = JSON.parse(order.details || "{}");
    } catch {
      details = {};
    }
    
    details.botId = botId;
    
    // Update the order with the new details
    await db.updateOrder(orderId, { details: JSON.stringify(details) });
    
    console.log(`[UPDATE-BOT-LINK] Successfully linked botId: ${botId} to orderId: ${orderId}`);
    
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error updating bot link:", error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
