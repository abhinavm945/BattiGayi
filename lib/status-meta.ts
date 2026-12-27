import type { LocalityStatus } from "./types";

export const STATUS_META: Record<
  LocalityStatus,
  {
    label: string;
    shortLabel: string;
    dotColor: string;
    badgeBg: string;
    badgeText: string;
    borderColor: string;
    description: string;
  }
> = {
  NORMAL: {
    label: "Power On",
    shortLabel: "Normal",
    dotColor: "#16a34a",
    badgeBg: "bg-emerald-50",
    badgeText: "text-emerald-700",
    borderColor: "border-emerald-300",
    description: "Normal power supply reported.",
  },
  OUTAGE: {
    label: "Unexplained Outage",
    shortLabel: "Outage",
    dotColor: "#dc2626",
    badgeBg: "bg-red-50",
    badgeText: "text-red-700",
    borderColor: "border-red-300",
    description: "5+ citizens reported a power cut. 1-hour escalation clock running.",
  },
  ESCALATED: {
    label: "Escalated (60+ mins)",
    shortLabel: "Escalated",
    dotColor: "#991b1b",
    badgeBg: "bg-red-950/10",
    badgeText: "text-red-900",
    borderColor: "border-red-700",
    description: "Crossed 1 hour. Official escalation email sent to JPDCL sub-division.",
  },
  SHUTDOWN: {
    label: "Scheduled Shutdown",
    shortLabel: "Shutdown",
    dotColor: "#d97706",
    badgeBg: "bg-amber-50",
    badgeText: "text-amber-800",
    borderColor: "border-amber-300",
    description: "Official shutdown / maintenance with known restoration time.",
  },
  DISPATCHED: {
    label: "Team Dispatched",
    shortLabel: "Dispatched",
    dotColor: "#2563eb",
    badgeBg: "bg-blue-50",
    badgeText: "text-blue-700",
    borderColor: "border-blue-300",
    description: "Fault acknowledged by JPDCL; repair team is on the way.",
  },
};

export function formatDurationSince(isoDate: string, nowMs: number): string {
  const diffSec = Math.max(
    0,
    Math.floor((nowMs - new Date(isoDate).getTime()) / 1000)
  );
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, "0")).join(":");
}

export function formatCountdownTo(isoDate: string, nowMs: number): string {
  const diffSec = Math.max(
    0,
    Math.floor((new Date(isoDate).getTime() - nowMs) / 1000)
  );
  if (diffSec === 0) return "Due now";
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

export function formatIstTime(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return isoDate;
  }
}
