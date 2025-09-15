import { NextRequest, NextResponse } from "next/server";
import { updateBotStatus } from "@/lib/twap.server";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const botId = parseInt(id, 10);
    if (isNaN(botId)) {
      return NextResponse.json(
        { error: "Invalid bot id" },
        { status: 400 }
      );
    }

    const { status } = await request.json();
    const validStatuses = ["idle", "running", "paused", "stopped"];
    if (!validStatuses.includes(status)) {
      return NextResponse.json(
        { error: "Invalid status" },
        { status: 400 }
      );
    }

    const updated = await updateBotStatus(botId, status);
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating TWAP bot status:", error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}