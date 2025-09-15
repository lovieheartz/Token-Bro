import { NextRequest, NextResponse } from "next/server";
import { deleteBot } from "@/lib/twap.server";

export async function DELETE(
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
    await deleteBot(botId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("Error deleting TWAP bot:", error);
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}