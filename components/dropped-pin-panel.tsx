"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  X,
  Zap,
  ZapOff,
} from "lucide-react";
import type {
  LocalityWithIncident,
  MapApiResponse,
  ReportType,
} from "@/lib/types";
import { STATUS_META, formatIstTime } from "@/lib/status-meta";

interface DroppedPinPanelProps {
  userLocation: {
    lat: number;
    lng: number;
    label?: string;
    source: "gps" | "manual";
  };
  localities: LocalityWithIncident[];
  onClose: () => void;
  onReportComplete: (snapshot?: {
    localities?: LocalityWithIncident[];
    stats?: MapApiResponse["stats"];
  }) => Promise<void>;
}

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

export function DroppedPinPanel({
  userLocation,
  localities,
  onClose,
  onReportComplete,
}: DroppedPinPanelProps) {
  const [submitting, setSubmitting] = useState<ReportType | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const analysis = useMemo(() => {
    let nearest: LocalityWithIncident | null = null;
    let nearestDistKm = Infinity;

    const nearbySpots: { lat: number; lng: number; created_at: string }[] = [];

    for (const loc of localities) {
      const d = haversineKm(
        userLocation.lat,
        userLocation.lng,
        loc.lat,
        loc.lng
      );
      if (d < nearestDistKm) {
        nearestDistKm = d;
        nearest = loc;
      }
      for (const spot of loc.localized_spots ?? []) {
        if (
          haversineKm(userLocation.lat, userLocation.lng, spot.lat, spot.lng) <=
          0.5
        ) {
          nearbySpots.push(spot);
        }
      }
    }

    return { nearest, nearestDistKm, nearbySpots };
  }, [localities, userLocation]);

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
    if (!analysis.nearest) return;
    setSubmitting(type);
    setFeedback(null);

    try {
      const deviceHash = getOrCreateDeviceHash();
      let coords: { lat: number; lng: number } | null = null;
      if (type === "OUTAGE") {
        coords =
          userLocation.source === "gps"
            ? { lat: userLocation.lat, lng: userLocation.lng }
            : await getCurrentGps();

        if (!coords) {
          setFeedback({
            type: "error",
            text: "Live GPS permission is required to report an outage (prevents fake reports).",
          });
          setSubmitting(null);
          return;
        }
      }

      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          localityId: analysis.nearest.id,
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
            ? `Area-wide outage confirmed near ${analysis.nearest.name}!`
            : `GPS fault pinned (~150m radius). ${data.recent_outage_reports}/${data.quorum_threshold} reports in ${analysis.nearest.name}.`,
        });
      } else {
        setFeedback({
          type: "success",
          text: data.resolved
            ? `Power restored near ${analysis.nearest.name}!`
            : `Restoration vote logged for ${analysis.nearest.name}.`,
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

  const nearest = analysis.nearest;
  const nearAreaIncident =
    nearest && analysis.nearestDistKm <= 2.0 ? nearest.active_incident : null;
  const nearMeta =
    nearest && nearAreaIncident ? STATUS_META[nearest.current_status] : null;

  return (
    <div className="w-full max-w-sm rounded-3xl border border-cyan-400/30 bg-slate-900/95 text-white shadow-2xl backdrop-blur-xl overflow-hidden">
      <div className="border-b border-white/10 px-4 py-3.5 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300">
            <MapPin className="h-3.5 w-3.5" />
            <span>Batti Report · Selected Spot</span>
          </div>
          <h2 className="text-base font-extrabold text-white mt-0.5">
            {userLocation.label || "Dropped Pin"}
          </h2>
          <div className="text-[10px] font-mono text-slate-400">
            {userLocation.lat.toFixed(5)}, {userLocation.lng.toFixed(5)}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          aria-label="Close pin report"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-4 space-y-3">
        {nearAreaIncident && nearMeta && nearest ? (
          <div className="rounded-2xl border border-red-400/35 bg-red-500/15 p-3 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-red-200">
              <AlertTriangle className="h-4 w-4 text-red-400" />
              <span>
                {nearMeta.label} in {nearest.name}
              </span>
            </div>
            <div className="text-[11px] text-red-100/90">
              {nearAreaIncident.report_count} reports · Started{" "}
              {formatIstTime(nearAreaIncident.started_at)} IST
              {nearAreaIncident.etr_time
                ? ` · ETR ${formatIstTime(nearAreaIncident.etr_time)}`
                : ""}
            </div>
          </div>
        ) : analysis.nearbySpots.length > 0 ? (
          <div className="rounded-2xl border border-orange-400/35 bg-orange-500/15 p-3 text-xs space-y-1">
            <div className="font-bold text-orange-200">
              ⚠️ {analysis.nearbySpots.length} Localized Outage Report(s) within
              500m
            </div>
            <div className="text-[11px] text-orange-100/85">
              Latest reported at{" "}
              {formatIstTime(
                analysis.nearbySpots[analysis.nearbySpots.length - 1].created_at
              )}{" "}
              IST.
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/15 p-3 text-xs text-emerald-100 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              <strong>Power Normal</strong> — No outages reported within 500m of
              this location.
            </span>
          </div>
        )}

        {nearest && (
          <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11px] text-slate-300 flex items-center justify-between gap-2">
            <span className="truncate">
              Nearest Feeder: <strong>{nearest.name}</strong>
            </span>
            <span className="font-mono text-slate-400 shrink-0">
              {analysis.nearestDistKm.toFixed(1)} km
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={submitting !== null || !nearest}
            onClick={() => handleReport("OUTAGE")}
            className="flex flex-col items-center justify-center gap-0.5 rounded-2xl bg-red-600 px-3 py-2.5 text-white font-bold shadow-lg hover:bg-red-500 disabled:opacity-50 cursor-pointer"
          >
            <ZapOff className="h-4 w-4" />
            <span className="text-xs">
              {submitting === "OUTAGE" ? "Sending..." : "Light Gayi ⚡"}
            </span>
          </button>

          <button
            type="button"
            disabled={submitting !== null || !nearest}
            onClick={() => handleReport("RESTORED")}
            className="flex flex-col items-center justify-center gap-0.5 rounded-2xl bg-emerald-600 px-3 py-2.5 text-white font-bold shadow-lg hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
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
