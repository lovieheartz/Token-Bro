import { NextResponse } from "next/server";
import { getOrderDB, initializeDatabase } from "@/lib/database";

// Initialize database
async function ensureDatabaseInitialized() {
  try {
    await initializeDatabase();
  } catch (error) {
    console.error('[DATABASE] Failed to initialize:', error);
  }
}

export async function GET() {
  try {
    // Initialize database if needed
    await ensureDatabaseInitialized();
    
    const db = getOrderDB();
    const analytics = await db.getAnalytics();

    console.log('[ANALYTICS] Generated analytics:', analytics);
    return NextResponse.json(analytics);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('[ANALYTICS] Error:', errorMessage);
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}