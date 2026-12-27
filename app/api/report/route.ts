import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getActiveIncidentForLocality,
  getAllLocalitiesWithIncidents,
  getDb,
  setLocalityStatus,
} from "@/lib/db";
import { runEscalationCheck } from "@/lib/escalation";
import { broadcastMapUpdate } from "@/lib/realtime";
import type { Locality, ReportType } from "@/lib/types";

const QUORUM_THRESHOLD = 5;
const QUORUM_WINDOW_MINUTES = 90;
const DEVICE_COOLDOWN_MINUTES = 30;
const MAX_LOCALITY_DISTANCE_KM = 25;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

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
      localityId?: string;
      type?: ReportType;
      deviceHash?: string;
      lat?: number;
      lng?: number;
    };

    const localityId = body.localityId?.trim();
    const type = body.type;
    const clientIp =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rawHash = body.deviceHash?.trim() || `${clientIp}-anon`;
    const deviceHash = crypto
      .createHash("sha256")
      .update(`${rawHash}:${clientIp}`)
      .digest("hex")
      .slice(0, 24);

    if (!localityId || (type !== "OUTAGE" && type !== "RESTORED")) {
      return NextResponse.json(
        { error: "Invalid localityId or report type" },
        { status: 400 }
      );
    }

    const db = getDb();
    const locality = db
      .prepare("SELECT * FROM localities WHERE id = ?")
      .get(localityId) as unknown as Locality | undefined;

    if (!locality) {
      return NextResponse.json(
        { error: "Locality not found" },
        { status: 404 }
      );
    }

    // Anti-spam: 1 report per device per locality per type per 30 minutes
    // (allows reporting "Light Aa Gayi" right after "Light Gayi" if power returns in minutes)
    const cooldownCutoff = new Date(
      Date.now() - DEVICE_COOLDOWN_MINUTES * 60 * 1000
    ).toISOString();

    const recentByDevice = db
      .prepare(
        `SELECT id FROM reports
         WHERE locality_id = ? AND device_hash = ? AND type = ? AND created_at >= ?
         LIMIT 1`
      )
      .get(localityId, deviceHash, type, cooldownCutoff);

    if (recentByDevice) {
      return NextResponse.json(
        {
          error:
            type === "OUTAGE"
              ? "You already reported an outage for this locality within the last 30 minutes."
              : "You already reported power restored for this locality within the last 30 minutes.",
          cooldown: true,
        },
        { status: 429 }
      );
    }

    const hasValidCoords =
      typeof body.lat === "number" &&
      Number.isFinite(body.lat) &&
      typeof body.lng === "number" &&
      Number.isFinite(body.lng);

    if (type === "OUTAGE") {
      if (!hasValidCoords) {
        return NextResponse.json(
          {
            error:
              "Live GPS location is required to report an outage (prevents fake reports).",
            gps_required: true,
          },
          { status: 403 }
        );
      }

      const distKm = haversineKm(
        body.lat!,
        body.lng!,
        locality.lat,
        locality.lng
      );
      if (distKm > MAX_LOCALITY_DISTANCE_KM) {
        return NextResponse.json(
          {
            error: `Your GPS location is ${distKm.toFixed(1)} km away from ${locality.name}. You can only report outages for your current area.`,
            gps_out_of_range: true,
          },
          { status: 403 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    let activeIncident = getActiveIncidentForLocality(localityId);

    const reportLat = hasValidCoords ? body.lat! : locality.lat;
    const reportLng = hasValidCoords ? body.lng! : locality.lng;

    const reportId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO reports (id, locality_id, incident_id, type, device_hash, lat, lng, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      reportId,
      localityId,
      activeIncident?.id ?? null,
      type,
      deviceHash,
      reportLat,
      reportLng,
      nowIso
    );

    const windowCutoff = new Date(
      Date.now() - QUORUM_WINDOW_MINUTES * 60 * 1000
    ).toISOString();

    if (type === "OUTAGE") {
      const countRow = db
        .prepare(
          `SELECT COUNT(DISTINCT device_hash) as cnt, MIN(created_at) as first_at
           FROM reports
           WHERE locality_id = ? AND type = 'OUTAGE' AND created_at >= ?`
        )
        .get(localityId, windowCutoff) as { cnt: number; first_at: string | null };

      const uniqueCount = countRow.cnt;
      const firstReportAt = countRow.first_at || nowIso;
      const minsSinceFirst =
        (Date.now() - new Date(firstReportAt).getTime()) / 60000;
      const crossedOneHourWithOngoingReports =
        minsSinceFirst >= 60 && uniqueCount >= 2;

      if (activeIncident) {
        const newCount = activeIncident.report_count + 1;
        db.prepare(
          "UPDATE incidents SET report_count = ? WHERE id = ?"
        ).run(newCount, activeIncident.id);
      } else if (
        uniqueCount >= QUORUM_THRESHOLD ||
        crossedOneHourWithOngoingReports
      ) {
        // Anchor started_at to the FIRST person who reported an outage in this area
        const incidentId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO incidents (id, locality_id, status, report_count, restore_count, started_at)
           VALUES (?, ?, 'OUTAGE', ?, 0, ?)`
        ).run(incidentId, localityId, uniqueCount, firstReportAt);

        db.prepare(
          `UPDATE reports SET incident_id = ?
           WHERE locality_id = ? AND type = 'OUTAGE' AND created_at >= ? AND incident_id IS NULL`
        ).run(incidentId, localityId, windowCutoff);

        setLocalityStatus(localityId, "OUTAGE");
        activeIncident = getActiveIncidentForLocality(localityId);

        // If 1 hour already elapsed since the first person's report, escalate immediately
        if (minsSinceFirst >= 60) {
          await runEscalationCheck(req.nextUrl.origin);
          activeIncident = getActiveIncidentForLocality(localityId);
        }
      }

      broadcastMapUpdate();

      return NextResponse.json({
        ok: true,
        type,
        localityId,
        recent_outage_reports: uniqueCount,
        quorum_threshold: QUORUM_THRESHOLD,
        quorum_reached: uniqueCount >= QUORUM_THRESHOLD || Boolean(activeIncident),
        localized_only: !activeIncident,
        first_report_at: firstReportAt,
        status: activeIncident ? activeIncident.status : locality.current_status,
        ...buildMapSnapshot(),
      });
    } else {
      // type === "RESTORED"
      const restoreRow = db
        .prepare(
          `SELECT COUNT(DISTINCT device_hash) as cnt FROM reports
           WHERE locality_id = ? AND type = 'RESTORED' AND created_at >= ?`
        )
        .get(localityId, windowCutoff) as { cnt: number };

      const restoreCount = restoreRow.cnt;
      let resolved = false;

      if (activeIncident) {
        const nextRestoreCount = activeIncident.restore_count + 1;
        if (restoreCount >= QUORUM_THRESHOLD || nextRestoreCount >= QUORUM_THRESHOLD) {
          db.prepare(
            `UPDATE incidents
             SET status = 'NORMAL', restore_count = ?, resolved_at = ?
             WHERE id = ?`
          ).run(nextRestoreCount, nowIso, activeIncident.id);
          setLocalityStatus(localityId, "NORMAL");
          resolved = true;
        } else {
          db.prepare(
            "UPDATE incidents SET restore_count = ? WHERE id = ?"
          ).run(nextRestoreCount, activeIncident.id);
        }
      } else {
        // If it was only a localized fault (<5 reports), let the reporting device clear its own localized outage
        const delResult = db
          .prepare(
            `DELETE FROM reports
             WHERE locality_id = ? AND device_hash = ? AND type = 'OUTAGE'`
          )
          .run(localityId, deviceHash) as { changes?: number };
        if ((delResult.changes ?? 0) > 0) {
          resolved = true;
        }
      }

      broadcastMapUpdate();

      return NextResponse.json({
        ok: true,
        type,
        localityId,
        recent_restore_reports: restoreCount,
        quorum_threshold: QUORUM_THRESHOLD,
        resolved,
        status: resolved ? "NORMAL" : locality.current_status,
        ...buildMapSnapshot(),
      });
    }
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to record report",
      },
      { status: 500 }
    );
  }
}
