import { Resend } from "resend";

export interface EscalationEmailPayload {
  to: string;
  localityName: string;
  subdivision: string;
  reportCount: number;
  startedAt: string;
  actionToken: string;
  baseUrl?: string;
}

export interface EmailResult {
  sent: boolean;
  provider: "resend" | "mock";
  to: string;
  subject: string;
  magicLinks: {
    dispatched: string;
    shutdownEtr: string;
    restored: string;
  };
  error?: string;
}

function formatIstTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export async function sendEscalationEmail(
  payload: EscalationEmailPayload
): Promise<EmailResult> {
  const appUrl = (
    payload.baseUrl ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000"
  ).replace(/\/$/, "");

  const dispatchedUrl = `${appUrl}/official/respond?token=${encodeURIComponent(payload.actionToken)}&action=DISPATCHED`;
  const shutdownEtrUrl = `${appUrl}/official/respond?token=${encodeURIComponent(payload.actionToken)}&action=SHUTDOWN_ETR`;
  const restoredUrl = `${appUrl}/official/respond?token=${encodeURIComponent(payload.actionToken)}&action=RESTORED`;

  const subject = `[BattiGayi Alert] 60+ Min Power Outage in ${payload.localityName} (${payload.reportCount} Reports)`;
  const startedIst = formatIstTime(payload.startedAt);

  const html = `
  <!DOCTYPE html>
  <html>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; padding: 24px; color: #0f172a;">
      <div style="max-width: 580px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden;">
        <div style="background: #991b1b; color: #ffffff; padding: 20px 24px;">
          <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.9;">
            BattiGayi Jammu · 1-Hour Auto-Escalation
          </div>
          <h1 style="margin: 6px 0 0; font-size: 22px; line-height: 1.3;">
            Unresolved Outage: ${payload.localityName}
          </h1>
        </div>

        <div style="padding: 24px;">
          <p style="margin: 0 0 14px; font-size: 15px; line-height: 1.6;">
            <strong>${payload.reportCount} residents</strong> in <strong>${payload.localityName}</strong> (${payload.subdivision}) have been without power for <strong>60+ minutes</strong>.
          </p>

          <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 14px 16px; margin-bottom: 22px; font-size: 14px;">
            <div><strong>Outage Started:</strong> ${startedIst} (IST)</div>
            <div style="margin-top: 4px;"><strong>Public Status:</strong> Escalated — awaiting official JPDCL response</div>
          </div>

          <p style="margin: 0 0 14px; font-size: 14px; font-weight: 600; color: #334155;">
            Respond in 1 click (no login required):
          </p>

          <div style="display: grid; gap: 10px;">
            <a href="${dispatchedUrl}" style="display: block; text-align: center; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 700; padding: 13px 16px; border-radius: 10px; font-size: 15px;">
              Fault Detected – Team Dispatched
            </a>
            <a href="${shutdownEtrUrl}" style="display: block; text-align: center; background: #d97706; color: #ffffff; text-decoration: none; font-weight: 700; padding: 13px 16px; border-radius: 10px; font-size: 15px; margin-top: 8px;">
              Report Shutdown / Add ETR
            </a>
            <a href="${restoredUrl}" style="display: block; text-align: center; background: #16a34a; color: #ffffff; text-decoration: none; font-weight: 700; padding: 13px 16px; border-radius: 10px; font-size: 15px; margin-top: 8px;">
              Power Restored
            </a>
          </div>

          <p style="margin: 22px 0 0; font-size: 12px; color: #64748b;">
            This single-use link updates the live Jammu outage map immediately for citizens in ${payload.localityName}.
          </p>
        </div>
      </div>
    </body>
  </html>
  `;

  const apiKey = process.env.RESEND_API_KEY;
  const isConfigured =
    Boolean(apiKey) &&
    apiKey !== "re_your_api_key_here" &&
    !payload.to.endsWith(".local");

  const magicLinks = {
    dispatched: dispatchedUrl,
    shutdownEtr: shutdownEtrUrl,
    restored: restoredUrl,
  };

  if (!isConfigured) {
    return {
      sent: false,
      provider: "mock",
      to: payload.to,
      subject,
      magicLinks,
    };
  }

  try {
    const resend = new Resend(apiKey);
    const fromEmail =
      process.env.RESEND_FROM_EMAIL || "BattiGayi Jammu <onboarding@resend.dev>";

    const { error } = await resend.emails.send({
      from: fromEmail,
      to: [payload.to],
      subject,
      html,
    });

    if (error) {
      return {
        sent: false,
        provider: "resend",
        to: payload.to,
        subject,
        magicLinks,
        error: error.message,
      };
    }

    return {
      sent: true,
      provider: "resend",
      to: payload.to,
      subject,
      magicLinks,
    };
  } catch (err) {
    return {
      sent: false,
      provider: "resend",
      to: payload.to,
      subject,
      magicLinks,
      error: err instanceof Error ? err.message : "Failed to send email",
    };
  }
}
