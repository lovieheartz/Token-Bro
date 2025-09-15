import { NextRequest, NextResponse } from "next/server";
import { getOrderDB, initializeDatabase } from "@/lib/database";

async function ensureDatabaseInitialized() {
  try {
    await initializeDatabase();
  } catch (error) {
    console.error('[DATABASE] Failed to initialize:', error);
  }
}

export async function POST(request: NextRequest) {
  await ensureDatabaseInitialized();
  
  try {
    const { transactionId, status, txHash } = await request.json();
    
    if (!transactionId || !status) {
      return NextResponse.json({
        success: false,
        error: "Missing required fields: transactionId and status"
      }, { status: 400 });
    }

    const db = getOrderDB();
    
    // Update the transaction status in database
    const updates: { status: string; tx_id?: string } = { status };
    if (txHash) {
      updates.tx_id = txHash;
    }
    
    await db.updateOrder(transactionId, updates);
    
    console.log(`[TRANSACTION] Updated transaction ${transactionId} to status: ${status}`);
    
    return NextResponse.json({
      success: true,
      message: `Transaction status updated to ${status}`
    });

  } catch (error) {
    console.error('[TRANSACTION] Update status error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    return NextResponse.json({
      success: false,
      error: errorMessage
    }, { status: 500 });
  }
}