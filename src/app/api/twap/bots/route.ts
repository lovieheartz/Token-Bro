import { NextRequest, NextResponse } from "next/server";
import { getTwapBotDB } from "@/lib/database";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { tokenPair, totalQuantity, parameters, publicKey, orderId } = body;
    if (!tokenPair || totalQuantity == null || !publicKey) {
      return NextResponse.json(
        { error: "tokenPair, totalQuantity, and publicKey are required" },
        { status: 400 }
      );
    }
    // Coerce and validate quantity
    const qty = Number(totalQuantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return NextResponse.json(
        { error: "totalQuantity must be a positive number" },
        { status: 400 }
      );
    }
    
    console.log(`[TWAP-BOTS] Creating bot for orderId: ${orderId}, publicKey: ${publicKey}, tokenPair: ${tokenPair}`);
    
    // Create bot in database using the correct function
    const botDB = getTwapBotDB();
    const botRecord = await botDB.createBot(
      publicKey,
      tokenPair,
      qty,
      { ...parameters, orderId } // Include orderId in parameters
    );
    
    console.log(`[TWAP-BOTS] Created bot with ID: ${botRecord.id} for orderId: ${orderId}`);
    
    return NextResponse.json({
      id: botRecord.id,
      token_pair: tokenPair,
      total_quantity: qty,
      executed_quantity: 0,
      parameters: { ...parameters, orderId },
      public_key: publicKey,
      status: 'idle'
    }, { status: 201 });
  } catch (error) {
    console.error("Error creating TWAP bot:", error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const botDB = getTwapBotDB();
    const bots = await botDB.listBots();
    return NextResponse.json(bots);
  } catch (error) {
    console.error("Error listing TWAP bots:", error);
    
    // Return mock data when database is unavailable
    const mockBots = [
      {
        id: "mock-1",
        public_key: "DemoWallet123...",
        token_mint: "So11111111111111111111111111111111111112",
        total_quantity: 1000,
        executed_quantity: 350,
        target_price: 0.0123,
        time_interval: 300,
        status: "active",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      },
      {
        id: "mock-2", 
        public_key: "DemoWallet456...",
        token_mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        total_quantity: 2500,
        executed_quantity: 1200,
        target_price: 0.0087,
        time_interval: 600,
        status: "paused",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }
    ];
    
    return NextResponse.json(mockBots);
  }
}