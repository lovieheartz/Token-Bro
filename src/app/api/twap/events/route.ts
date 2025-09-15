import { NextRequest } from "next/server";
// SSE endpoint for TWAP events
import { twapEvents } from "@/lib/twap.server";

export async function GET(request: NextRequest) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const push = (payload: unknown, eventName: 'status' | 'executed') => {
        const dataString = `event: ${eventName}\n` +
          `data: ${JSON.stringify(payload)}\n\n`;
        controller.enqueue(encoder.encode(dataString));
      };
      const statusListener = (payload: { type: 'status'; botId: number; status: string }) => push(payload, 'status');
      const execListener = (payload: { type: 'executed'; botId: number; executed_quantity: number }) => push(payload, 'executed');
      twapEvents.on('status', statusListener);
      twapEvents.on('executed', execListener);
      // Keep the stream alive until the client closes
      const keepAliveId = setInterval(() => {
        controller.enqueue(encoder.encode(':keep-alive\n\n'));
      }, 20000);
      // Cleanup listeners on close
      request.signal.addEventListener('abort', () => {
        twapEvents.off('status', statusListener);
        twapEvents.off('executed', execListener);
        clearInterval(keepAliveId);
        controller.close();
      });
    }
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    }
  });
}