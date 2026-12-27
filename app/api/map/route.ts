import { NextRequest, NextResponse } from "next/server";
import { getAllLocalitiesWithIncidents } from "@/lib/db";
import { runEscalationCheck } from "@/lib/escalation";
import { broadcastMapUpdate } from "@/lib/realtime";

export const dynamic = "force-dynamic";

declare global {
  // eslint-disable-next-line no-var
  var __battigayiLastEscCheck: number | undefined;
}

export async function GET(req: NextRequest) {
  try {
    // Automatically check and send overdue 60-minute official escalation notices (throttled every 30s)
    const now = Date.now();
    if (
      !global.__battigayiLastEscCheck ||
      now - global.__battigayiLastEscCheck > 30000
    ) {
      global.__battigayiLastEscCheck = now;
      const baseUrl =
        process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
        req.nextUrl.origin;
      const escalated = await runEscalationCheck(baseUrl).catch(() => []);
      if (escalated.length > 0) {
        broadcastMapUpdate();
      }
    }

    const localities = getAllLocalitiesWithIncidents();

    const stats = {
      total: localities.length,
      normal: localities.filter((l) => l.current_status === "NORMAL").length,
      outage: localities.filter((l) => l.current_status === "OUTAGE").length,
      escalated: localities.filter((l) => l.current_status === "ESCALATED").length,
      shutdown: localities.filter((l) => l.current_status === "SHUTDOWN").length,
      dispatched: localities.filter((l) => l.current_status === "DISPATCHED").length,
    };

    return NextResponse.json({
      localities,
      server_time: new Date().toISOString(),
      stats,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load map state",
      },
      { status: 500 }
    );
  }
}
