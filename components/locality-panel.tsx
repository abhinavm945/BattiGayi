"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldAlert,
  Truck,
  Users,
  X,
  Zap,
  ZapOff,
} from "lucide-react";
import type {
  LocalityWithIncident,
  MapApiResponse,
  ReportType,
} from "@/lib/types";
import {
  STATUS_META,
  formatCountdownTo,
  formatDurationSince,
  formatIstTime,
} from "@/lib/status-meta";

interface LocalityPanelProps {
  selected: LocalityWithIncident;
  onClose: () => void;
  onReportComplete: (snapshot?: {
    localities?: LocalityWithIncident[];
    stats?: MapApiResponse["stats"];
  }) => Promise<void>;
  nowMs: number;
  userLocation?: {
    lat: number;
    lng: number;
    label?: string;
    source?: "gps" | "manual";
  } | null;
  isWatching?: boolean;
  onToggleWatch?: (localityId: string) => void;
}

function getOrCreateDeviceHash(): string {
  if (typeof window === "undefined") return "ssr-device";
  const key = "battigayi_device_id";
  let id = window.localStorage.getItem(key);
  if (!id) {
    id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, id);
  }
  return id;
}

export function LocalityPanel({
  selected,
  onClose,
  onReportComplete,
  nowMs,
  userLocation = null,
  isWatching = false,
  onToggleWatch,
}: LocalityPanelProps) {
  const [submitting, setSubmitting] = useState<ReportType | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const getCurrentGps = (): Promise<{ lat: number; lng: number } | null> => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 2500, maximumAge: 15000 }
      );
    });
  };

  const handleReport = async (type: ReportType) => {
    setSubmitting(type);
    setFeedback(null);

    try {
      const deviceHash = getOrCreateDeviceHash();
      let coords: { lat: number; lng: number } | null = null;
      if (type === "OUTAGE") {
        // Strictly require real browser GPS (not a manually dropped pin)
        coords =
          userLocation?.source === "gps"
            ? { lat: userLocation.lat, lng: userLocation.lng }
            : await getCurrentGps();

        if (!coords) {
          setFeedback({
            type: "error",
            text: "Live GPS permission is required to report an outage. Enable Location access in your browser.",
          });
          setSubmitting(null);
          return;
        }
      }
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          localityId: selected.id,
          type,
          deviceHash,
          lat: coords?.lat,
          lng: coords?.lng,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        quorum_reached?: boolean;
        recent_outage_reports?: number;
        recent_restore_reports?: number;
        quorum_threshold?: number;
        resolved?: boolean;
        localities?: LocalityWithIncident[];
        stats?: MapApiResponse["stats"];
      };

      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Could not submit report.",
        });
      } else if (type === "OUTAGE") {
        setFeedback({
          type: "success",
          text: data.quorum_reached
            ? `Area-wide outage confirmed in ${selected.name}!`
            : `GPS fault pinned (~150m radius). ${data.recent_outage_reports}/${data.quorum_threshold} reports for area-wide outage.`,
        });
      } else {
        setFeedback({
          type: "success",
          text: data.resolved
            ? `Power restored! ${selected.name} is back to Normal.`
            : `Restoration vote logged (${data.recent_restore_reports}/${data.quorum_threshold} needed).`,
        });
      }

      await onReportComplete(
        data.localities && data.stats
          ? { localities: data.localities, stats: data.stats }
          : undefined
      );
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while submitting report.",
      });
    } finally {
      setSubmitting(null);
    }
  };

  const meta = STATUS_META[selected.current_status];
  const inc = selected.active_incident;

  // Compute 60-minute official escalation email countdown
  const escalationStartIso =
    inc?.started_at || selected.first_outage_report_at || null;
  const escalationTargetIso = escalationStartIso
    ? new Date(new Date(escalationStartIso).getTime() + 60 * 60 * 1000).toISOString()
    : null;
  const elapsedSec = escalationStartIso
    ? Math.max(0, Math.floor((nowMs - new Date(escalationStartIso).getTime()) / 1000))
    : 0;
  const escalationProgressPct = Math.min(100, Math.round((elapsedSec / 3600) * 100));

  return (
    <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-slate-900/90 text-white shadow-2xl backdrop-blur-xl overflow-hidden">
      <div className="border-b border-white/10 px-4 py-3.5 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <MapPin className="h-3 w-3 text-cyan-400" />
            <span>{selected.subdivision}</span>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <h2 className="text-base font-extrabold text-white">
              {selected.name}
            </h2>
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border border-white/15 bg-white/10"
              style={{ color: "#fff" }}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  selected.current_status === "ESCALATED"
                    ? "marker-escalated-pulse"
                    : ""
                }`}
                style={{ backgroundColor: meta.dotColor }}
              />
              {meta.shortLabel}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          aria-label="Close locality card"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-4 space-y-3 max-h-[38vh] sm:max-h-[48vh] overflow-y-auto">
        {selected.current_status === "NORMAL" &&
          selected.recent_outage_reports > 0 && (
            <div className="rounded-2xl border border-orange-400/30 bg-orange-500/15 p-3 text-xs text-orange-100 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-orange-200">
                  Localized Fault (~150m GPS Radius)
                </span>
                <span className="rounded-full bg-orange-500/30 px-2 py-0.5 font-bold text-orange-100">
                  {selected.recent_outage_reports} / 5
                </span>
              </div>
              {selected.first_outage_report_at && escalationTargetIso && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-orange-200/90">
                    <span>Clock (1st report):</span>
                    <span className="font-mono font-bold">
                      {formatDurationSince(
                        selected.first_outage_report_at,
                        nowMs
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-amber-200 font-semibold">
                    <span>Official Email Timer:</span>
                    <span className="font-mono font-bold">
                      {formatCountdownTo(escalationTargetIso, nowMs)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-orange-950/60 overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all duration-1000"
                      style={{ width: `${escalationProgressPct}%` }}
                    />
                  </div>
                </div>
              )}
              <p className="text-[11px] text-orange-200/80 leading-relaxed">
                150m localized radius around reported GPS pins. 5 reports or 60
                mins of ongoing reports escalates to JPDCL.
              </p>
            </div>
          )}

        {selected.current_status === "NORMAL" &&
          selected.recent_outage_reports === 0 && (
            <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/15 p-3 text-xs text-emerald-100 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                Power supply is normal. Tap <strong>Light Gayi</strong> to pin
                your GPS radius.
              </span>
            </div>
          )}

        {(selected.current_status === "OUTAGE" ||
          selected.current_status === "ESCALATED") &&
          inc && (
            <div className="rounded-2xl border border-red-400/35 bg-red-500/15 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-red-200 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  Outage Duration
                </span>
                <span className="font-mono text-base font-extrabold text-white">
                  {formatDurationSince(inc.started_at, nowMs)}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs text-red-100">
                <span className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-red-300" />
                  Citizens reporting
                </span>
                <span className="font-bold">{inc.report_count} residents</span>
              </div>

              {selected.current_status === "ESCALATED" && inc.escalated_at ? (
                <div className="rounded-xl bg-red-900/90 border border-red-400/40 px-3 py-2 text-[11px] font-medium text-white flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-red-200" />
                  <span>
                    Email sent to <strong>{selected.subdivision}</strong> at{" "}
                    <strong>{formatIstTime(inc.escalated_at)}</strong> —
                    Awaiting official reply.
                  </span>
                </div>
              ) : (
                escalationTargetIso && (
                  <div className="rounded-xl bg-slate-950/50 border border-red-400/25 px-3 py-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-red-200 font-semibold">
                        Official Email to JPDCL in:
                      </span>
                      <span className="font-mono font-extrabold text-amber-300">
                        {formatCountdownTo(escalationTargetIso, nowMs)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-red-950/80 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-400 to-red-500 transition-all duration-1000"
                        style={{ width: `${escalationProgressPct}%` }}
                      />
                    </div>
                    <div className="text-[10px] text-red-200/75 truncate">
                      Target: {selected.subdivision} ({selected.official_email})
                    </div>
                  </div>
                )
              )}
            </div>
          )}

        {selected.current_status === "SHUTDOWN" && inc && (
          <div className="rounded-2xl border border-amber-400/35 bg-amber-500/15 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" />
                Scheduled Shutdown
              </span>
              {inc.etr_time && (
                <span className="font-mono text-xs font-bold text-amber-100">
                  {formatCountdownTo(inc.etr_time, nowMs)}
                </span>
              )}
            </div>
            <div className="text-sm font-semibold text-white">
              {inc.official_reason || "Scheduled Maintenance"}
            </div>
            {inc.etr_time && (
              <div className="text-xs text-amber-200">
                ETR: <strong>{formatIstTime(inc.etr_time)} IST</strong>
              </div>
            )}
          </div>
        )}

        {selected.current_status === "DISPATCHED" && inc && (
          <div className="rounded-2xl border border-blue-400/35 bg-blue-500/15 p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-bold text-blue-100">
              <Truck className="h-4 w-4 text-blue-400" />
              <span>JPDCL Repair Team Dispatched</span>
            </div>
            <p className="text-xs text-blue-200/90">
              {inc.official_reason ||
                "Fault acknowledged by JPDCL. Repair team is on the way."}
            </p>
          </div>
        )}

        {userLocation && (
          <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/15 px-3 py-2 text-[11px] text-cyan-100 flex items-center justify-between">
            <span>
              📍 Pin: <strong>{userLocation.label || "Exact Location"}</strong>
            </span>
            <span className="font-mono text-[10px] text-cyan-200">
              {userLocation.lat.toFixed(4)}, {userLocation.lng.toFixed(4)}
            </span>
          </div>
        )}

        <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 flex items-center justify-between text-[11px]">
          <span className="text-slate-400">Logged Outage History</span>
          <span className="font-bold text-slate-200">
            {selected.total_incidents} cuts · {selected.total_downtime_minutes}m
          </span>
        </div>

        {/* Live Incident Audit Timeline & Notify Me */}
        {inc && (
          <div className="rounded-2xl border border-white/10 bg-slate-950/50 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Incident Timeline
              </span>
              {onToggleWatch && (
                <button
                  type="button"
                  onClick={() => onToggleWatch(selected.id)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold border transition-colors cursor-pointer ${
                    isWatching
                      ? "bg-cyan-500 text-slate-950 border-cyan-300"
                      : "bg-white/10 text-white border-white/15 hover:bg-white/20"
                  }`}
                >
                  {isWatching ? (
                    <>
                      <BellRing className="h-3 w-3" />
                      <span>Alert Active</span>
                    </>
                  ) : (
                    <>
                      <Bell className="h-3 w-3" />
                      <span>Notify Me</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="space-y-1.5 text-[11px] text-slate-300 pl-2 border-l border-white/15">
              <div>
                <span className="text-slate-400 font-mono">
                  {formatIstTime(inc.started_at)}
                </span>{" "}
                — Outage clock started ({inc.report_count} reports)
              </div>
              {inc.escalated_at && (
                <div>
                  <span className="text-red-300 font-mono">
                    {formatIstTime(inc.escalated_at)}
                  </span>{" "}
                  — Auto-escalated to JPDCL Sub-Division
                </div>
              )}
              {inc.official_reason && (
                <div>
                  <span className="text-amber-300 font-semibold">Official:</span>{" "}
                  {inc.official_reason}
                  {inc.etr_time
                    ? ` (ETR ${formatIstTime(inc.etr_time)})`
                    : ""}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Pinned One-Tap Citizen Reporting (Always visible on mobile) */}
      <div className="border-t border-white/10 bg-slate-950/60 p-3 space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => handleReport("OUTAGE")}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-red-600 px-3 py-3 text-white font-bold shadow-lg hover:bg-red-500 active:scale-[0.98] disabled:opacity-50 transition-all cursor-pointer"
          >
            <ZapOff className="h-4 w-4" />
            <span className="text-xs">
              {submitting === "OUTAGE" ? "Sending..." : "Light Gayi ⚡"}
            </span>
          </button>

          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => handleReport("RESTORED")}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-3 py-3 text-white font-bold shadow-lg hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-50 transition-all cursor-pointer"
          >
            <Zap className="h-4 w-4" />
            <span className="text-xs">
              {submitting === "RESTORED" ? "Sending..." : "Light Aa Gayi ✅"}
            </span>
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-3 py-2 text-[11px] font-medium ${
              feedback.type === "success"
                ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30"
                : "bg-red-500/20 text-red-200 border border-red-400/30"
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>
    </div>
  );
}
