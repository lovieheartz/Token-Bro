import { NextRequest, NextResponse } from "next/server";
import { getOrderDB, initializeDatabase } from "@/lib/database";

// Initialize database
async function ensureDatabaseInitialized() {
  try {
    await initializeDatabase();
  } catch (error) {
    console.error('[DATABASE] Failed to initialize:', error);
  }
}

export async function GET(request: NextRequest) {
  try {
    // Initialize database if needed
    await ensureDatabaseInitialized();
    
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '10', 10);
    const inputToken = searchParams.get('inputToken') || undefined;
    const outputToken = searchParams.get('outputToken') || undefined;
    const status = searchParams.get('status') || undefined;

    const db = getOrderDB();
    const result = await db.getOrders({
      inputToken,
      outputToken,
      status,
      page,
      limit
    });

    // Format data to match frontend expectations
    const formattedData = result.data.map(order => ({
      timestamp: order.timestamp || order.created_at,
      orderType: order.order_type,
      inputToken: order.input_token,
      outputToken: order.output_token,
      amount: order.amount.toString(),
      executedAmount: order.executed_amount?.toString() || '0',
      price: order.price?.toString() || '0',
      txId: order.tx_id || '',
      status: order.status,
      details: order.details || ''
    }));

    console.log(`[HISTORY] Returning ${formattedData.length} items (page ${page}/${Math.ceil(result.total / limit)})`);
    return NextResponse.json({
      data: formattedData,
      total: result.total,
      page,
      limit
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('[HISTORY] Error:', errorMessage);
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}