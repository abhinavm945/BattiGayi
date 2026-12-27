"use client";

import { useState } from "react";
import { Sparkles, X } from "lucide-react";

interface NoticeParserModalProps {
  open: boolean;
  onClose: () => void;
  onParsed: () => Promise<void>;
}

const NOTICE_TEMPLATES = [
  {
    id: "33kv",
    label: "33kV Line Maintenance",
    text: "Due to 33kV line maintenance, power supply to Channi Himmat and Trikuta Nagar will remain affected on 27 Dec from 10:00 AM to 2:00 PM.",
  },
  {
    id: "transformer",
    label: "Transformer Upgrade",
    text: "JPDCL Notice: Urgent transformer replacement work in Gandhi Nagar, Nanak Nagar and Shastri Nagar. Power will remain shut from 11:30 AM to 3:30 PM.",
  },
  {
    id: "feeder",
    label: "Feeder & Tree Trimming",
    text: "Due to 11kV feeder repair and tree branch trimming, electricity supply in Janipur, Roop Nagar and Muthi will be affected from 9:00 AM to 1:00 PM.",
  },
];

export function NoticeParserModal({
  open,
  onClose,
  onParsed,
}: NoticeParserModalProps) {
  const [selectedTemplate, setSelectedTemplate] = useState(
    NOTICE_TEMPLATES[0].id
  );
  const [text, setText] = useState(NOTICE_TEMPLATES[0].text);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const selectTemplate = (tpl: (typeof NOTICE_TEMPLATES)[number]) => {
    setSelectedTemplate(tpl.id);
    setText(tpl.text);
    setError(null);
    setResult(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch("/api/parse-notice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as {
        error?: string;
        updated_localities?: string[];
        parsed?: { reason: string; etr_label: string | null; parser_mode: string };
      };

      if (!res.ok) {
        setError(data.error || "Failed to parse notice.");
      } else {
        setResult(
          `Updated ${data.updated_localities?.join(", ")} to SHUTDOWN (${data.parsed?.reason}${data.parsed?.etr_label ? ` till ${data.parsed.etr_label}` : ""}) via ${data.parsed?.parser_mode} parser.`
        );
        await onParsed();
      }
    } catch {
      setError("Network error while parsing notice.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl bg-slate-900 text-white shadow-2xl border border-white/15 overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                AI JPDCL Shutdown Notice Parser
              </h3>
              <p className="text-[11px] text-slate-400">
                Pick a pre-generated template or edit location & time below.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Scenario Templates */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Scenario Templates
            </span>
            <div className="flex flex-wrap gap-1.5">
              {NOTICE_TEMPLATES.map((tpl) => {
                const active = selectedTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => selectTemplate(tpl)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? "bg-amber-400 text-slate-950 border-amber-300"
                        : "bg-white/5 text-slate-300 border-white/15 hover:bg-white/10"
                    }`}
                  >
                    {tpl.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              JPDCL Notice Text (editable)
            </label>
            <textarea
              rows={4}
              required
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full rounded-2xl border border-white/15 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/20 border border-red-400/30 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          {result && (
            <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/30 px-3 py-2 text-xs text-emerald-200 font-medium">
              {result}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={loading || !text.trim()}
              className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-sm hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Parsing..." : "Parse & Pin Shutdowns"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
