import { NextRequest, NextResponse } from "next/server";

interface TWAPRecord {
  publicKey: string;
  spread: number;
  dailyAllocation: number;
  status: "idle" | "running" | "paused" | "completed";
  executed: number;
}

const store = new Map<string, TWAPRecord>();

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, publicKey, spread, dailyAllocation } = body;

    if (!publicKey || !action) {
      return NextResponse.json({ error: "publicKey and action are required" }, { status: 400 });
    }

    let record = store.get(publicKey);
    if (!record) {
      // initialize new TWAP record
      record = {
        publicKey,
        spread: spread || 0,
        dailyAllocation: dailyAllocation || 0,
        status: "idle",
        executed: 0
      };
      store.set(publicKey, record);
    }

    switch (action) {
      case "start":
        if (spread != null) record.spread = spread;
        if (dailyAllocation != null) record.dailyAllocation = dailyAllocation;
        record.status = "running";
        record.executed = 0;
        break;
      case "pause":
        record.status = "paused";
        break;
      case "resume":
        if (record.status === "paused") record.status = "running";
        break;
      case "reset":
        record.status = "idle";
        record.executed = 0;
        break;
      case "status":
        // just return current record
        break;
      default:
        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    store.set(publicKey, record);
    return NextResponse.json({ success: true, record });
  } catch (error) {
    console.error("TWAP API error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}