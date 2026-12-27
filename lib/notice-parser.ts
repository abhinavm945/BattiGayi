import { JAMMU_LOCALITIES } from "./seed-data";

export interface ParsedShutdownNotice {
  locality_ids: string[];
  locality_names: string[];
  reason: string;
  etr_time: string | null;
  etr_label: string | null;
  parser_mode: "gemini" | "openai" | "deterministic";
}

function parseTimeStringToIso(timeStr: string): string | null {
  const match = timeStr.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
  if (!match) return null;

  let hours = Number.parseInt(match[1], 10);
  const minutes = match[2] ? Number.parseInt(match[2], 10) : 0;
  const meridiem = match[3].toUpperCase();

  if (meridiem === "PM" && hours < 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;

  // Build IST timestamp for today; if already passed by > 30 mins, use tomorrow
  const now = new Date();
  const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const target = new Date(istNow);
  target.setUTCHours(hours, minutes, 0, 0);

  if (target.getTime() < istNow.getTime() - 30 * 60 * 1000) {
    target.setUTCDate(target.getUTCDate() + 1);
  }

  const utcTarget = new Date(target.getTime() - 5.5 * 60 * 60 * 1000);
  return utcTarget.toISOString();
}

function deterministicParse(rawText: string): ParsedShutdownNotice {
  const lower = rawText.toLowerCase();
  const matched = JAMMU_LOCALITIES.filter((loc) => {
    const parts = loc.name.toLowerCase().split("/").map((p) => p.trim());
    return parts.some((part) => lower.includes(part));
  });

  // Extract time range like "from 10:00 AM to 2:00 PM" or "till 4:30 PM"
  const rangeMatch = rawText.match(
    /(?:to|till|until|-)\s*(\d{1,2}(?::\d{2})?\s*(?:AM|PM))/i
  );
  const singleTimeMatch = rawText.match(/(\d{1,2}(?::\d{2})?\s*(?:AM|PM))/i);
  const etrLabel = rangeMatch?.[1] || singleTimeMatch?.[1] || null;
  const etrIso = etrLabel ? parseTimeStringToIso(etrLabel) : null;

  let reason = "Scheduled JPDCL Maintenance";
  if (/33\s*kv|11\s*kv|line maintenance|feeder/i.test(rawText)) {
    const m = rawText.match(/(?:due to|for)\s+([^,.]+)/i);
    reason = m ? m[1].trim() : "33kV / 11kV Line Maintenance";
  } else if (/transformer/i.test(rawText)) {
    reason = "Transformer Maintenance / Repair";
  } else if (/tree|weather|storm|wind/i.test(rawText)) {
    reason = "Weather / Tree Trimming Shutdown";
  }

  return {
    locality_ids: matched.map((m) => m.id),
    locality_names: matched.map((m) => m.name),
    reason,
    etr_time: etrIso,
    etr_label: etrLabel,
    parser_mode: "deterministic",
  };
}

export async function parseShutdownNotice(
  rawText: string
): Promise<ParsedShutdownNotice> {
  const localityList = JAMMU_LOCALITIES.map((l) => `${l.id}: ${l.name}`).join(
    ", "
  );

  const systemPrompt = `You parse JPDCL Jammu power shutdown notices into strict JSON.
Available Jammu localities (id: name): ${localityList}.
Return ONLY valid JSON with keys:
- "locality_ids": string[] (matching IDs from the list above)
- "reason": string (concise reason, e.g. "33kV line maintenance")
- "etr_label": string | null (end time like "2:00 PM" if mentioned)`;

  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [{ text: `${systemPrompt}\n\nNotice:\n${rawText}` }],
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
            },
          }),
        }
      );

      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          const parsed = JSON.parse(text) as {
            locality_ids?: string[];
            reason?: string;
            etr_label?: string | null;
          };
          const validIds = (parsed.locality_ids ?? []).filter((id) =>
            JAMMU_LOCALITIES.some((l) => l.id === id)
          );
          if (validIds.length > 0) {
            return {
              locality_ids: validIds,
              locality_names: validIds.map(
                (id) => JAMMU_LOCALITIES.find((l) => l.id === id)!.name
              ),
              reason: parsed.reason || "Scheduled JPDCL Maintenance",
              etr_time: parsed.etr_label
                ? parseTimeStringToIso(parsed.etr_label)
                : null,
              etr_label: parsed.etr_label ?? null,
              parser_mode: "gemini",
            };
          }
        }
      }
    } catch {
      // Fall through to OpenAI or deterministic parser
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: rawText },
          ],
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const text = data.choices?.[0]?.message?.content;
        if (text) {
          const parsed = JSON.parse(text) as {
            locality_ids?: string[];
            reason?: string;
            etr_label?: string | null;
          };
          const validIds = (parsed.locality_ids ?? []).filter((id) =>
            JAMMU_LOCALITIES.some((l) => l.id === id)
          );
          if (validIds.length > 0) {
            return {
              locality_ids: validIds,
              locality_names: validIds.map(
                (id) => JAMMU_LOCALITIES.find((l) => l.id === id)!.name
              ),
              reason: parsed.reason || "Scheduled JPDCL Maintenance",
              etr_time: parsed.etr_label
                ? parseTimeStringToIso(parsed.etr_label)
                : null,
              etr_label: parsed.etr_label ?? null,
              parser_mode: "openai",
            };
          }
        }
      }
    } catch {
      // Fall through to deterministic parser
    }
  }

  return deterministicParse(rawText);
}
