import { NextRequest, NextResponse } from "next/server";
import { runEscalationCheck } from "@/lib/escalation";
import { broadcastMapUpdate } from "@/lib/realtime";

async function handleEscalationCheck(req: NextRequest) {
  try {
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      req.nextUrl.origin;
    const escalated = await runEscalationCheck(baseUrl);
    if (escalated.length > 0) {
      broadcastMapUpdate();
    }

    return NextResponse.json({
      ok: true,
      escalated_count: escalated.length,
      escalated,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to run escalation check",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return handleEscalationCheck(req);
}

export async function GET(req: NextRequest) {
  return handleEscalationCheck(req);
}
