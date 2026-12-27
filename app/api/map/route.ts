import { NextResponse } from "next/server";
import { getAllLocalitiesWithIncidents } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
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
