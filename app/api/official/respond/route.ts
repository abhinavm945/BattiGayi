import { NextRequest, NextResponse } from "next/server";
import { getDb, setLocalityStatus } from "@/lib/db";
import { broadcastMapUpdate } from "@/lib/realtime";
import type { Incident, Locality, OfficialActionType } from "@/lib/types";

function parseTimeTodayIst(timeValue: string): string {
  // Accepts either ISO string or "HH:MM" (24h from <input type="time">)
  if (timeValue.includes("T")) {
    return timeValue;
  }
  const [hStr, mStr] = timeValue.split(":");
  const hours = Number.parseInt(hStr || "16", 10);
  const minutes = Number.parseInt(mStr || "30", 10);

  const now = new Date();
  const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const target = new Date(istNow);
  target.setUTCHours(hours, minutes, 0, 0);

  if (target.getTime() < istNow.getTime() - 15 * 60 * 1000) {
    target.setUTCDate(target.getUTCDate() + 1);
  }

  return new Date(target.getTime() - 5.5 * 60 * 60 * 1000).toISOString();
}

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("token")?.trim();
    if (!token) {
      return NextResponse.json({ error: "Missing token" }, { status: 400 });
    }

    const db = getDb();
    const incident = db
      .prepare("SELECT * FROM incidents WHERE action_token = ? LIMIT 1")
      .get(token) as unknown as Incident | undefined;

    if (!incident) {
      return NextResponse.json(
        { error: "Invalid or expired action token" },
        { status: 404 }
      );
    }

    const locality = db
      .prepare("SELECT * FROM localities WHERE id = ?")
      .get(incident.locality_id) as unknown as Locality | undefined;

    return NextResponse.json({
      incident,
      locality,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to verify token",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      token?: string;
      action?: OfficialActionType;
      reason?: string;
      etrTime?: string;
    };

    const token = body.token?.trim();
    const action = body.action;

    if (!token || !action) {
      return NextResponse.json(
        { error: "Missing token or action" },
        { status: 400 }
      );
    }

    const db = getDb();
    const incident = db
      .prepare("SELECT * FROM incidents WHERE action_token = ? LIMIT 1")
      .get(token) as unknown as Incident | undefined;

    if (!incident) {
      return NextResponse.json(
        { error: "Invalid or expired action token" },
        { status: 404 }
      );
    }

    const locality = db
      .prepare("SELECT * FROM localities WHERE id = ?")
      .get(incident.locality_id) as unknown as Locality;

    const nowIso = new Date().toISOString();

    if (action === "DISPATCHED") {
      db.prepare(
        `UPDATE incidents
         SET status = 'DISPATCHED',
             official_reason = COALESCE(?, 'Fault detected — JPDCL repair team dispatched')
         WHERE id = ?`
      ).run(body.reason?.trim() || null, incident.id);
      setLocalityStatus(incident.locality_id, "DISPATCHED");
      broadcastMapUpdate();

      return NextResponse.json({
        ok: true,
        status: "DISPATCHED",
        locality_name: locality.name,
        message: `Thank you, citizens in ${locality.name} have been notified that the repair team is on the way.`,
      });
    }

    if (action === "SHUTDOWN_ETR") {
      const reason = body.reason?.trim() || "Scheduled Maintenance";
      const etrIso = body.etrTime?.trim()
        ? parseTimeTodayIst(body.etrTime.trim())
        : new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

      db.prepare(
        `UPDATE incidents
         SET status = 'SHUTDOWN',
             official_reason = ?,
             etr_time = ?
         WHERE id = ?`
      ).run(reason, etrIso, incident.id);
      setLocalityStatus(incident.locality_id, "SHUTDOWN");
      broadcastMapUpdate();

      return NextResponse.json({
        ok: true,
        status: "SHUTDOWN",
        locality_name: locality.name,
        official_reason: reason,
        etr_time: etrIso,
        message: `Shutdown notice and ETR published for ${locality.name}.`,
      });
    }

    if (action === "RESTORED") {
      db.prepare(
        `UPDATE incidents
         SET status = 'NORMAL',
             resolved_at = ?,
             official_reason = COALESCE(official_reason, 'Power supply restored by JPDCL')
         WHERE id = ?`
      ).run(nowIso, incident.id);
      setLocalityStatus(incident.locality_id, "NORMAL");
      broadcastMapUpdate();

      const downtimeMins = Math.max(
        1,
        Math.round(
          (Date.now() - new Date(incident.started_at).getTime()) / 60000
        )
      );

      return NextResponse.json({
        ok: true,
        status: "NORMAL",
        locality_name: locality.name,
        downtime_minutes: downtimeMins,
        message: `Power marked restored for ${locality.name}. Total logged downtime: ${downtimeMins} mins.`,
      });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to process official response",
      },
      { status: 500 }
    );
  }
}
