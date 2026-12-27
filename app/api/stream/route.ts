import { subscribeMapUpdates } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET() {
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: string) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${data}\n\n`)
          );
        } catch {
          // stream closed
        }
      };

      send("connected", JSON.stringify({ ts: Date.now() }));

      const unsubscribe = subscribeMapUpdates(() => {
        send("map-update", JSON.stringify({ ts: Date.now() }));
      });

      const heartbeat = setInterval(() => {
        send("ping", JSON.stringify({ ts: Date.now() }));
      }, 25000);

      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
      };
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
