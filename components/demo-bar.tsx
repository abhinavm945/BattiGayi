"use client";

import { useState } from "react";
import { FastForward, MailOpen, RotateCcw, Zap } from "lucide-react";

interface DemoBarProps {
  onRefresh: () => Promise<void>;
  onSelectGandhiNagar: () => void;
}

export function DemoBar({ onRefresh, onSelectGandhiNagar }: DemoBarProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [magicLink, setMagicLink] = useState<string | null>(null);

  const trigger = async (
    action: "simulate_reports" | "fast_forward" | "official_shutdown" | "reset"
  ) => {
    setBusy(action);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/demo/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, localityId: "gandhi-nagar" }),
      });
      const data = (await res.json()) as {
        message?: string;
        magic_links?: { shutdownEtr: string } | null;
      };
      if (data.magic_links?.shutdownEtr) {
        setMagicLink(data.magic_links.shutdownEtr);
      }
      if (action === "reset") {
        setMagicLink(null);
      } else {
        onSelectGandhiNagar();
      }
      setStatusMsg(data.message || "Done");
      await onRefresh();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 w-[95vw] max-w-3xl">
      {statusMsg && (
        <div className="rounded-full bg-slate-900/95 text-white px-4 py-1.5 text-xs font-medium shadow-lg backdrop-blur flex items-center gap-3">
          <span>{statusMsg}</span>
          {magicLink && (
            <a
              href={magicLink}
              target="_blank"
              rel="noreferrer"
              className="underline text-amber-300 font-bold"
            >
              Open Magic Link ↗
            </a>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-700/60 bg-slate-900/95 px-3 py-2.5 text-white shadow-2xl backdrop-blur">
        <span className="px-2 text-[10px] font-bold uppercase tracking-widest text-amber-400">
          Stage Demo
        </span>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => trigger("simulate_reports")}
          className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-bold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
        >
          <Zap className="h-3.5 w-3.5" />
          Simulate 5 Reports (Gandhi Nagar)
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => trigger("fast_forward")}
          className="inline-flex items-center gap-1.5 rounded-xl bg-rose-800 px-3 py-1.5 text-xs font-bold hover:bg-rose-900 disabled:opacity-50 cursor-pointer"
        >
          <FastForward className="h-3.5 w-3.5" />
          Fast-Forward 1 Hour
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => {
            if (magicLink) {
              window.open(magicLink, "_blank", "noopener,noreferrer");
            } else {
              trigger("official_shutdown");
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
        >
          <MailOpen className="h-3.5 w-3.5" />
          {magicLink ? "Open Official Reply" : "Trigger Official ETR"}
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => trigger("reset")}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-700 px-3 py-1.5 text-xs font-bold hover:bg-slate-600 disabled:opacity-50 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Map
        </button>
      </div>
    </div>
  );
}
