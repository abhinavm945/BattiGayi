import crypto from "node:crypto";
import { getDb, setLocalityStatus } from "./db";
import { sendEscalationEmail, type EmailResult } from "./email";

export interface EscalatedItem {
  incident_id: string;
  locality_id: string;
  locality_name: string;
  escalated_at: string;
  action_token: string;
  email_result: EmailResult;
}

export async function runEscalationCheck(
  baseUrl?: string
): Promise<EscalatedItem[]> {
  const db = getDb();
  const sixtyMinsAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const dueIncidents = db
    .prepare(
      `SELECT i.id, i.locality_id, i.report_count, i.started_at,
              l.name as locality_name, l.subdivision, l.official_email
       FROM incidents i
       JOIN localities l ON l.id = i.locality_id
       WHERE i.status = 'OUTAGE'
         AND i.resolved_at IS NULL
         AND i.escalated_at IS NULL
         AND i.started_at <= ?`
    )
    .all(sixtyMinsAgo) as unknown as {
    id: string;
    locality_id: string;
    report_count: number;
    started_at: string;
    locality_name: string;
    subdivision: string;
    official_email: string;
  }[];

  const results: EscalatedItem[] = [];
  const nowIso = new Date().toISOString();

  for (const inc of dueIncidents) {
    const token = crypto.randomUUID();

    db.prepare(
      `UPDATE incidents
       SET status = 'ESCALATED', escalated_at = ?, action_token = ?
       WHERE id = ?`
    ).run(nowIso, token, inc.id);

    setLocalityStatus(inc.locality_id, "ESCALATED");

    const emailResult = await sendEscalationEmail({
      to: inc.official_email,
      localityName: inc.locality_name,
      subdivision: inc.subdivision,
      reportCount: inc.report_count,
      startedAt: inc.started_at,
      actionToken: token,
      baseUrl,
    });

    // Optional Telegram Bot & Webhook escalation
    const tgToken = process.env.TELEGRAM_BOT_TOKEN;
    const tgChatId = process.env.TELEGRAM_CHAT_ID;
    if (tgToken && tgChatId) {
      const msg = [
        `🚨 *BattiGayi 1-Hour Escalation*`,
        `*Locality:* ${inc.locality_name} (${inc.subdivision})`,
        `*Reports:* ${inc.report_count} citizens without power for 60+ mins`,
        ``,
        `1-Click Official Actions:`,
        `• Team Dispatched: ${emailResult.magicLinks.dispatched}`,
        `• Add Shutdown ETR: ${emailResult.magicLinks.shutdownEtr}`,
        `• Power Restored: ${emailResult.magicLinks.restored}`,
      ].join("\n");

      fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: tgChatId,
          text: msg,
          parse_mode: "Markdown",
        }),
      }).catch(() => {});
    }

    const webhookUrl = process.env.ESCALATION_WEBHOOK_URL;
    if (webhookUrl) {
      fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "OUTAGE_ESCALATED",
          locality: inc.locality_name,
          subdivision: inc.subdivision,
          reportCount: inc.report_count,
          startedAt: inc.started_at,
          magicLinks: emailResult.magicLinks,
        }),
      }).catch(() => {});
    }

    results.push({
      incident_id: inc.id,
      locality_id: inc.locality_id,
      locality_name: inc.locality_name,
      escalated_at: nowIso,
      action_token: token,
      email_result: emailResult,
    });
  }

  return results;
}
