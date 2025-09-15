import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const orders = await request.json();
    if (!Array.isArray(orders)) {
      return NextResponse.json(
        { success: false, error: "Expected an array of orders" },
        { status: 400 }
      );
    }

    const baseUrl = request.nextUrl?.origin || "";
    const results = await Promise.all(
      orders.map(async (order) => {
        try {
          const res = await fetch(`${baseUrl}/api/execute-order`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(order),
          });
          const data = await res.json();
          return { success: true, status: res.status, data };
        } catch (error) {
          const msg = error instanceof Error ? error.message : "Unknown error";
          console.error(`[BATCH] Error executing order: ${msg}`, error);
          return { success: false, error: msg };
        }
      })
    );

    return NextResponse.json({ success: true, results });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("[BATCH] Fatal error in batch execution:", error);
    return NextResponse.json(
      { success: false, error: errorMessage },
      { status: 500 }
    );
  }
}