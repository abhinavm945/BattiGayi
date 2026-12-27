import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getActiveIncidentForLocality,
  getDb,
  setLocalityStatus,
} from "@/lib/db";
import { parseShutdownNotice } from "@/lib/notice-parser";
import { broadcastMapUpdate } from "@/lib/realtime";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { text?: string };
    const rawText = body.text?.trim();

    if (!rawText) {
      return NextResponse.json(
        { error: "Please paste a JPDCL shutdown notice." },
        { status: 400 }
      );
    }

    const parsed = await parseShutdownNotice(rawText);

    if (parsed.locality_ids.length === 0) {
      return NextResponse.json(
        {
          error:
            "Could not match any seeded Jammu localities in the notice text. Try mentioning e.g. Channi Himmat, Trikuta Nagar, or Gandhi Nagar.",
          parsed,
        },
        { status: 422 }
      );
    }

    const db = getDb();
    const nowIso = new Date().toISOString();
    const defaultEtr = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const etrTime = parsed.etr_time || defaultEtr;

    for (const localityId of parsed.locality_ids) {
      const existing = getActiveIncidentForLocality(localityId);
      if (existing) {
        db.prepare(
          `UPDATE incidents
           SET status = 'SHUTDOWN',
               official_reason = ?,
               etr_time = ?
           WHERE id = ?`
        ).run(parsed.reason, etrTime, existing.id);
      } else {
        const incidentId = crypto.randomUUID();
        const token = crypto.randomUUID();
        db.prepare(
          `INSERT INTO incidents (id, locality_id, status, report_count, restore_count, started_at, action_token, official_reason, etr_time)
           VALUES (?, ?, 'SHUTDOWN', 0, 0, ?, ?, ?, ?)`
        ).run(incidentId, localityId, nowIso, token, parsed.reason, etrTime);
      }

      setLocalityStatus(localityId, "SHUTDOWN");
    }

    broadcastMapUpdate();

    return NextResponse.json({
      ok: true,
      parsed,
      updated_localities: parsed.locality_names,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to parse shutdown notice",
      },
      { status: 500 }
    );
  }
}
