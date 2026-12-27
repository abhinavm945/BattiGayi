"use client";

import { BarChart3, ShieldAlert, X } from "lucide-react";
import type { LocalityWithIncident } from "@/lib/types";
import { STATUS_META } from "@/lib/status-meta";

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  localities: LocalityWithIncident[];
  stormRisk: boolean;
  onSelectLocality: (id: string) => void;
}

export function LeaderboardModal({
  open,
  onClose,
  localities,
  stormRisk,
  onSelectLocality,
}: LeaderboardModalProps) {
  if (!open) return null;

  const sorted = [...localities].sort((a, b) => {
    if (b.total_downtime_minutes !== a.total_downtime_minutes) {
      return b.total_downtime_minutes - a.total_downtime_minutes;
    }
    if (b.total_incidents !== a.total_incidents) {
      return b.total_incidents - a.total_incidents;
    }
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl bg-slate-900 text-white border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                JPDCL Feeder SLA & Reliability Board
              </h3>
              <p className="text-[11px] text-slate-400">
                Ranked by logged downtime & outage frequency across Jammu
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

        {stormRisk && (
          <div className="mx-5 mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              <strong>Predictive Trip Risk Active:</strong> Live rain/wind in
              Jammu increases 11kV/33kV feeder trip probability.
            </span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5 space-y-2">
          {sorted.map((loc, idx) => {
            const meta = STATUS_META[loc.current_status];
            const reliability = Math.max(
              60,
              Math.round(100 - loc.total_downtime_minutes * 0.25)
            );
            return (
              <button
                key={loc.id}
                type="button"
                onClick={() => {
                  onSelectLocality(loc.id);
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-left hover:bg-white/10 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-5 text-xs font-mono font-bold text-slate-400">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {loc.name}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {loc.subdivision}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="text-xs font-bold text-white">
                      {loc.total_downtime_minutes}m · {loc.total_incidents} cuts
                    </div>
                    <div className="text-[10px] text-slate-400">
                      SLA Score: {reliability}%
                    </div>
                  </div>

                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold border border-white/15 bg-slate-950/60"
                    style={{ color: "#fff" }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: meta.dotColor }}
                    />
                    {meta.shortLabel}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
