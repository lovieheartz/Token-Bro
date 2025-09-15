import { NextRequest } from "next/server";
import { executeOrder } from "@/lib/order-executor";
import { formatDebugLog } from "@/lib/log-utils";

export async function POST(request: NextRequest) {
  try {
    const response = await executeOrder(request);
    console.log(formatDebugLog("/api/execute-order", {
      Response: {
        status: response.status,
        statusText: response.statusText
      }
    }));
    return response;
  } catch (error) {
    console.error(formatDebugLog("/api/execute-order", {
      Error: error instanceof Error ? error.message : String(error)
    }));
    return new Response(JSON.stringify({ success: false, error: "Internal server error" }), { status: 500 });
  }
}