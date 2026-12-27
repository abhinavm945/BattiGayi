"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Truck,
  Zap,
} from "lucide-react";
import type { Incident, Locality, OfficialActionType } from "@/lib/types";
import { formatIstTime } from "@/lib/status-meta";

const SHUTDOWN_REASONS = [
  "Scheduled Maintenance",
  "Transformer Fault",
  "Feeder Trip",
  "Weather / Tree Fall",
];

function OfficialRespondContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const initialAction =
    (searchParams.get("action") as OfficialActionType | null) || "SHUTDOWN_ETR";

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [incident, setIncident] = useState<Incident | null>(null);
  const [locality, setLocality] = useState<Locality | null>(null);

  const [action, setAction] = useState<OfficialActionType>(initialAction);
  const [reason, setReason] = useState("Scheduled Maintenance");
  const [etrTime, setEtrTime] = useState("16:30");
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("Missing action token in URL.");
      setLoading(false);
      return;
    }

    fetch(`/api/official/respond?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          error?: string;
          incident?: Incident;
          locality?: Locality;
        };
        if (!res.ok) {
          setError(data.error || "Invalid or expired link.");
        } else {
          setIncident(data.incident ?? null);
          setLocality(data.locality ?? null);
        }
      })
      .catch(() => setError("Network error verifying link."))
      .finally(() => setLoading(false));
  }, [token]);

  const submitAction = async (chosenAction: OfficialActionType) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/official/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          action: chosenAction,
          reason: chosenAction === "SHUTDOWN_ETR" ? reason : undefined,
          etrTime: chosenAction === "SHUTDOWN_ETR" ? etrTime : undefined,
        }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setError(data.error || "Failed to update status.");
      } else {
        setDoneMessage(data.message || "Status updated on live Jammu map.");
      }
    } catch {
      setError("Network error submitting response.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 text-sm text-slate-600">
        Verifying official response link...
      </div>
    );
  }

  if (error && !incident) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md w-full rounded-2xl bg-white border border-red-200 p-6 text-center space-y-3 shadow-sm">
          <AlertTriangle className="h-8 w-8 text-red-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Link Unavailable</h1>
          <p className="text-sm text-slate-600">{error}</p>
          <Link
            href="/"
            className="inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
          >
            View Live Jammu Map
          </Link>
        </div>
      </div>
    );
  }

  if (doneMessage) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md w-full rounded-2xl bg-white border border-emerald-200 p-6 text-center space-y-4 shadow-md">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">
            Live Map Updated
          </h1>
          <p className="text-sm text-slate-700 leading-relaxed">
            {doneMessage}
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            Open Live Jammu Map →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-amber-400 fill-amber-400" />
            <div>
              <div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">
                JPDCL Official Quick-Reply
              </div>
              <h1 className="text-base font-bold">{locality?.name}</h1>
            </div>
          </div>
          <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold">
            {incident?.report_count ?? 0} Reports
          </span>
        </div>

        <div className="p-5 space-y-5">
          {incident && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
              <div>
                <strong>Sub-Division:</strong> {locality?.subdivision}
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                <span>
                  Outage started at{" "}
                  <strong>{formatIstTime(incident.started_at)} IST</strong>
                </span>
              </div>
            </div>
          )}

          {/* Action Selector Tabs */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
            {(
              [
                { id: "DISPATCHED" as const, label: "Dispatched" },
                { id: "SHUTDOWN_ETR" as const, label: "Add ETR" },
                { id: "RESTORED" as const, label: "Restored" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAction(tab.id)}
                className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                  action === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {action === "DISPATCHED" && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Confirm that the fault has been acknowledged and a JPDCL repair
                team is on the way to <strong>{locality?.name}</strong>.
              </p>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitAction("DISPATCHED")}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <Truck className="h-4 w-4" />
                {submitting
                  ? "Updating..."
                  : "Confirm Fault Detected – Team Dispatched"}
              </button>
            </div>
          )}

          {action === "SHUTDOWN_ETR" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Shutdown / Fault Reason
                </label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-amber-500 focus:outline-none"
                >
                  {SHUTDOWN_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Expected Restoration Time (ETR - IST)
                </label>
                <input
                  type="time"
                  value={etrTime}
                  onChange={(e) => setEtrTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => submitAction("SHUTDOWN_ETR")}
                className="w-full rounded-xl bg-amber-600 py-3 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? "Publishing ETR..."
                  : "Publish Shutdown & ETR to Map"}
              </button>
            </div>
          )}

          {action === "RESTORED" && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Confirm that power supply has been restored in{" "}
                <strong>{locality?.name}</strong>. This will close the incident
                and flip the map back to Green.
              </p>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitAction("RESTORED")}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                {submitting ? "Updating..." : "Confirm Power Restored"}
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function OfficialRespondPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
          Loading...
        </div>
      }
    >
      <OfficialRespondContent />
    </Suspense>
  );
}
