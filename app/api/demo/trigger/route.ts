import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getActiveIncidentForLocality,
  getAllLocalitiesWithIncidents,
  getDb,
  resetAllData,
  seedDemoData,
  setLocalityStatus,
} from "@/lib/db";
import { runEscalationCheck } from "@/lib/escalation";
import { broadcastMapUpdate } from "@/lib/realtime";

type DemoAction =
  | "simulate_reports"
  | "fast_forward"
  | "official_shutdown"
  | "seed_demo"
  | "reset";

function buildMapSnapshot() {
  const localities = getAllLocalitiesWithIncidents();
  const stats = {
    total: localities.length,
    normal: localities.filter((l) => l.current_status === "NORMAL").length,
    outage: localities.filter((l) => l.current_status === "OUTAGE").length,
    escalated: localities.filter((l) => l.current_status === "ESCALATED").length,
    shutdown: localities.filter((l) => l.current_status === "SHUTDOWN").length,
    dispatched: localities.filter((l) => l.current_status === "DISPATCHED").length,
  };
  return { localities, stats, server_time: new Date().toISOString() };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: DemoAction;
      localityId?: string;
    };

    const action = body.action;
    const localityId = body.localityId || "gandhi-nagar";
    const db = getDb();
    const nowIso = new Date().toISOString();

    if (action === "seed_demo") {
      resetAllData();
      seedDemoData();
      broadcastMapUpdate();
      return NextResponse.json({
        ok: true,
        action,
        message: "Demo scenarios loaded onto Jammu map.",
        ...buildMapSnapshot(),
      });
    }

    if (action === "reset") {
      resetAllData();
      broadcastMapUpdate();
      return NextResponse.json({
        ok: true,
        action,
        message: "All Jammu localities reset to NORMAL (Green).",
        ...buildMapSnapshot(),
      });
    }

    if (action === "simulate_reports") {
      // Clear any previous resolved/active state for clean demo
      const existing = getActiveIncidentForLocality(localityId);
      let incidentId = existing?.id;

      if (!existing) {
        incidentId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO incidents (id, locality_id, status, report_count, restore_count, started_at)
           VALUES (?, ?, 'OUTAGE', 5, 0, ?)`
        ).run(incidentId, localityId, nowIso);
      } else {
        db.prepare(
          "UPDATE incidents SET status = 'OUTAGE', report_count = report_count + 5 WHERE id = ?"
        ).run(existing.id);
      }

      const insertReport = db.prepare(
        `INSERT INTO reports (id, locality_id, incident_id, type, device_hash, lat, lng, created_at)
         VALUES (?, ?, ?, 'OUTAGE', ?, ?, ?, ?)`
      );
      const offsets = [
        [0.0018, -0.0015],
        [-0.0014, 0.0021],
        [0.0024, 0.0016],
        [-0.0021, -0.0018],
        [0.0004, 0.0005],
      ];
      const locRow = db
        .prepare("SELECT lat, lng FROM localities WHERE id = ?")
        .get(localityId) as { lat: number; lng: number } | undefined;
      const baseLat = locRow?.lat ?? 32.6974;
      const baseLng = locRow?.lng ?? 74.8569;

      for (let i = 0; i < 5; i++) {
        insertReport.run(
          crypto.randomUUID(),
          localityId,
          incidentId!,
          `demo-device-${Date.now()}-${i}`,
          baseLat + offsets[i][0],
          baseLng + offsets[i][1],
          nowIso
        );
      }

      setLocalityStatus(localityId, "OUTAGE");
      broadcastMapUpdate();

      return NextResponse.json({
        ok: true,
        action,
        localityId,
        message: "Simulated 5 unique citizen reports — Gandhi Nagar flipped to OUTAGE (Red).",
      });
    }

    if (action === "fast_forward") {
      const sixtyOneMinsAgo = new Date(
        Date.now() - 61 * 60 * 1000
      ).toISOString();

      let active = getActiveIncidentForLocality(localityId);
      if (!active) {
        const incidentId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO incidents (id, locality_id, status, report_count, restore_count, started_at)
           VALUES (?, ?, 'OUTAGE', 7, 0, ?)`
        ).run(incidentId, localityId, sixtyOneMinsAgo);
        setLocalityStatus(localityId, "OUTAGE");
      } else {
        db.prepare(
          `UPDATE incidents
           SET status = 'OUTAGE', started_at = ?, escalated_at = NULL
           WHERE id = ?`
        ).run(sixtyOneMinsAgo, active.id);
        setLocalityStatus(localityId, "OUTAGE");
      }

      const escalated = await runEscalationCheck(req.nextUrl.origin);
      broadcastMapUpdate();
      const first = escalated[0] ?? null;

      return NextResponse.json({
        ok: true,
        action,
        escalated_count: escalated.length,
        escalated,
        magic_links: first?.email_result.magicLinks ?? null,
        email_provider: first?.email_result.provider ?? "mock",
        email_sent: first?.email_result.sent ?? false,
        message:
          "Clock fast-forwarded 61 mins & 1-hour auto-escalation triggered!",
      });
    }

    if (action === "official_shutdown") {
      // Set Scheduled Shutdown till 4:30 PM IST (or +2h if past 4:30 PM)
      const now = new Date();
      const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
      const target = new Date(istNow);
      target.setUTCHours(16, 30, 0, 0);
      if (target.getTime() <= istNow.getTime()) {
        target.setUTCDate(target.getUTCDate() + 1);
      }
      const etrIso = new Date(
        target.getTime() - 5.5 * 60 * 60 * 1000
      ).toISOString();

      const active = getActiveIncidentForLocality(localityId);
      if (active) {
        db.prepare(
          `UPDATE incidents
           SET status = 'SHUTDOWN',
               official_reason = 'Scheduled Maintenance (Feeder 33kV)',
               etr_time = ?
           WHERE id = ?`
        ).run(etrIso, active.id);
      } else {
        db.prepare(
          `INSERT INTO incidents (id, locality_id, status, report_count, restore_count, started_at, action_token, official_reason, etr_time)
           VALUES (?, ?, 'SHUTDOWN', 5, 0, ?, ?, 'Scheduled Maintenance (Feeder 33kV)', ?)`
        ).run(
          crypto.randomUUID(),
          localityId,
          nowIso,
          crypto.randomUUID(),
          etrIso
        );
      }
      setLocalityStatus(localityId, "SHUTDOWN");
      broadcastMapUpdate();

      return NextResponse.json({
        ok: true,
        action,
        localityId,
        etr_time: etrIso,
        message:
          "Official reply recorded: Scheduled Maintenance till 4:30 PM (Amber).",
      });
    }

    return NextResponse.json({ error: "Invalid demo action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Demo trigger failed",
      },
      { status: 500 }
    );
  }
}
