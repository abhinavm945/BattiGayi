"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  BarChart3,
  FileText,
  Layers,
  LocateFixed,
  QrCode,
  RefreshCw,
  Search,
  Zap,
} from "lucide-react";
import type {
  LocalityStatus,
  LocalityWithIncident,
  MapApiResponse,
} from "@/lib/types";
import { STATUS_META } from "@/lib/status-meta";
import { JammuMap } from "@/components/jammu-map";
import { LocalityPanel } from "@/components/locality-panel";
import { DroppedPinPanel } from "@/components/dropped-pin-panel";
import { NoticeParserModal } from "@/components/notice-parser-modal";
import { QrModal } from "@/components/qr-modal";
import { LeaderboardModal } from "@/components/leaderboard-modal";
import { DemoBar } from "@/components/demo-bar";
import { WeatherOverlay } from "@/components/weather-overlay";

function BattiGayiDashboard() {
  const searchParams = useSearchParams();
  const isDemo = searchParams.get("demo") === "true";

  const [localities, setLocalities] = useState<LocalityWithIncident[]>([]);
  const [stats, setStats] = useState<MapApiResponse["stats"]>({
    total: 0,
    normal: 0,
    outage: 0,
    escalated: 0,
    shutdown: 0,
    dispatched: 0,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<LocalityStatus | "ALL">(
    "ALL"
  );
  const [basemapMode, setBasemapMode] = useState<"map" | "satellite">("map");
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [slaOpen, setSlaOpen] = useState(false);
  const [togglingDemo, setTogglingDemo] = useState(false);
  const [watchedIds, setWatchedIds] = useState<string[]>([]);
  const [restoreToast, setRestoreToast] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
    label?: string;
    source: "gps" | "manual";
    ts: number;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    { display_name: string; lat: string; lon: string }[]
  >([]);
  const [searching, setSearching] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [weatherReplayKey, setWeatherReplayKey] = useState(0);
  const [weather, setWeather] = useState<{
    temp_c: number;
    wind_kmh: number;
    condition: string;
    emoji: string;
    storm_risk: boolean;
  } | null>(null);

  const fetchMap = useCallback(async () => {
    try {
      const res = await fetch("/api/map", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as MapApiResponse;
      setLocalities((prev) => {
        if (watchedIds.length > 0 && prev.length > 0) {
          for (const id of watchedIds) {
            const oldLoc = prev.find((l) => l.id === id);
            const newLoc = data.localities.find((l) => l.id === id);
            if (
              oldLoc &&
              newLoc &&
              oldLoc.current_status !== "NORMAL" &&
              newLoc.current_status === "NORMAL"
            ) {
              const msg = `⚡ Power Restored in ${newLoc.name}! Light Aa Gayi!`;
              setRestoreToast(msg);
              setTimeout(() => setRestoreToast(null), 8000);
              if (
                typeof window !== "undefined" &&
                "Notification" in window &&
                Notification.permission === "granted"
              ) {
                new Notification("BattiGayi Jammu", { body: msg });
              }
            }
          }
        }
        return data.localities;
      });
      setStats(data.stats);
    } finally {
      setLoading(false);
    }
  }, [watchedIds]);

  const handleReportComplete = useCallback(
    async (snapshot?: {
      localities?: LocalityWithIncident[];
      stats?: MapApiResponse["stats"];
    }) => {
      if (snapshot?.localities && snapshot?.stats) {
        setLocalities(snapshot.localities);
        setStats(snapshot.stats);
        return;
      }
      await fetchMap();
    },
    [fetchMap]
  );

  useEffect(() => {
    fetchMap();
    fetch("/api/weather")
      .then((r) => (r.ok ? r.json() : null))
      .then((w) => {
        if (w) setWeather(w);
      })
      .catch(() => {});

    // Instant <200ms real-time sync via Server-Sent Events
    const evtSource = new EventSource("/api/stream");
    evtSource.addEventListener("map-update", () => {
      fetchMap();
    });

    const mapTimer = setInterval(fetchMap, 15000);
    const escTimer = setInterval(() => {
      fetch("/api/escalate/check", { method: "POST" }).catch(() => {});
    }, 60000);
    const clockTimer = setInterval(() => setNowMs(Date.now()), 1000);

    return () => {
      evtSource.close();
      clearInterval(mapTimer);
      clearInterval(escTimer);
      clearInterval(clockTimer);
    };
  }, [fetchMap]);

  const hasDemoOrActiveData =
    stats.outage + stats.escalated + stats.shutdown + stats.dispatched > 0 ||
    localities.some((l) => l.recent_outage_reports > 0);

  const handleToggleDemoData = async () => {
    setTogglingDemo(true);
    try {
      const res = await fetch("/api/demo/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: hasDemoOrActiveData ? "reset" : "seed_demo",
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          localities?: LocalityWithIncident[];
          stats?: MapApiResponse["stats"];
        };
        if (data.localities && data.stats) {
          setLocalities(data.localities);
          setStats(data.stats);
        } else {
          await fetchMap();
        }
      }
    } finally {
      setTogglingDemo(false);
    }
  };
  const handleToggleWatch = (localityId: string) => {
    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      Notification.requestPermission().catch(() => {});
    }
    setWatchedIds((prev) =>
      prev.includes(localityId)
        ? prev.filter((id) => id !== localityId)
        : [...prev, localityId]
    );
  };

  const setPreciseLocation = useCallback(
    (lat: number, lng: number, label: string, source: "gps" | "manual" = "manual") => {
      setSelectedId(null);
      setUserLocation({ lat, lng, label, source, ts: Date.now() });
    },
    []
  );

  const handleLocateMe = () => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const acc = Math.round(pos.coords.accuracy);
        const label =
          acc > 1500
            ? `Approx GPS (±${(acc / 1000).toFixed(1)} km)`
            : `Your GPS (±${acc}m)`;
        setPreciseLocation(
          pos.coords.latitude,
          pos.coords.longitude,
          label,
          "gps"
        );
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        const msg =
          err.code === 1
            ? "Location permission denied. Enable GPS in browser settings or tap a locality below."
            : "Could not get GPS fix. Tap any locality below or search your area.";
        setRestoreToast(msg);
        setTimeout(() => setRestoreToast(null), 5000);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    // Direct lat, lng support (e.g. "32.7266, 74.8570" or "32.7266 74.8570")
    const coordMatch = q.match(
      /^(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/
    );
    if (coordMatch) {
      const lat = Number.parseFloat(coordMatch[1]);
      const lng = Number.parseFloat(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        setPreciseLocation(lat, lng, `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
        setSearchResults([]);
        return;
      }
    }

    // Check matching seeded locality first
    const localMatch = localities.find((l) =>
      l.name.toLowerCase().includes(q.toLowerCase())
    );
    if (localMatch) {
      setPreciseLocation(localMatch.lat, localMatch.lng, localMatch.name);
      setSearchResults([]);
      return;
    }

    // Geocode via OpenStreetMap Nominatim scoped to Jammu
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q + ", Jammu, India")}&limit=5`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          display_name: string;
          lat: string;
          lon: string;
        }[];
        setSearchResults(data);
        if (data.length === 1) {
          setPreciseLocation(
            Number.parseFloat(data[0].lat),
            Number.parseFloat(data[0].lon),
            q
          );
          setSearchResults([]);
        }
      }
    } finally {
      setSearching(false);
    }
  };

  const filteredLocalities = useMemo(() => {
    if (statusFilter === "ALL") return localities;
    return localities.filter((l) => l.current_status === statusFilter);
  }, [localities, statusFilter]);

  const selectedLocality = useMemo(
    () => localities.find((l) => l.id === selectedId) ?? null,
    [localities, selectedId]
  );

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#0b1120] select-none">
      {/* Full-bleed Dark Thermal Map */}
      <JammuMap
        localities={filteredLocalities}
        selectedId={selectedId}
        onSelect={(loc) => setSelectedId(loc.id)}
        nowMs={nowMs}
        basemapMode={basemapMode}
        userLocation={userLocation}
        onMapClick={({ lat, lng }) =>
          setPreciseLocation(lat, lng, "Dropped Pin")
        }
      />

      {weather && (
        <WeatherOverlay
          key={`${weather.condition}-${weatherReplayKey}`}
          condition={weather.condition}
          durationMs={15000}
        />
      )}

      {/* Top Floating Header (Snap Map style) */}
      <header className="pointer-events-none absolute top-2 left-2.5 right-2.5 sm:top-3 sm:left-3 sm:right-3 z-20 flex flex-col gap-1.5 sm:gap-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
          {/* Left: Brand Pill + Search / Lat,Lng */}
          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0 max-w-md">
            <div className="flex items-center gap-2 rounded-full border border-white/15 bg-slate-900/90 px-2 sm:px-3.5 py-1.5 text-white shadow-xl backdrop-blur-md shrink-0">
              <div className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-amber-400 text-slate-950">
                <Zap className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-slate-950" />
              </div>
              <div className="leading-tight hidden md:block">
                <span className="text-sm font-extrabold tracking-tight">
                  BattiGayi
                </span>
                <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  Live
                </span>
              </div>
            </div>

            <div className="relative flex-1 min-w-0 max-w-xs">
              <form
                onSubmit={handleSearchSubmit}
                className="flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-900/90 px-2.5 sm:px-3 py-1.5 text-white shadow-xl backdrop-blur-md"
              >
                <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Area or 32.72, 74.85"
                  className="w-full min-w-0 bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none"
                />
                {searching && (
                  <span className="text-[10px] text-cyan-300">...</span>
                )}
              </form>

              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 rounded-2xl border border-white/15 bg-slate-900/95 p-1.5 shadow-2xl backdrop-blur-xl z-40 space-y-1">
                  {searchResults.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setPreciseLocation(
                          Number.parseFloat(item.lat),
                          Number.parseFloat(item.lon),
                          item.display_name.split(",")[0]
                        );
                        setSearchResults([]);
                      }}
                      className="w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10 truncate cursor-pointer"
                    >
                      {item.display_name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: City Title + Live Weather + Demo Toggle + Quick Notice */}
          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
            <div className="hidden sm:flex flex-col items-end text-right rounded-2xl border border-white/15 bg-slate-900/90 px-3.5 py-1.5 shadow-xl backdrop-blur-md">
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-extrabold text-white leading-none">
                  Jammu
                </span>
                {weather && (
                  <button
                    type="button"
                    onClick={() => setWeatherReplayKey((k) => k + 1)}
                    title="Replay weather effect"
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-white/20 cursor-pointer"
                  >
                    <span>{weather.emoji}</span>
                    <span>{weather.temp_c}°C</span>
                  </button>
                )}
              </div>
              <span
                className={`text-[11px] font-semibold mt-0.5 leading-tight ${
                  weather?.storm_risk ? "text-amber-300" : "text-slate-200"
                }`}
              >
                {weather?.storm_risk
                  ? `⚠️ ${weather.condition} (${weather.wind_kmh} km/h) · Feeder trip risk`
                  : stats.outage + stats.escalated > 0
                    ? `${stats.outage + stats.escalated} active outages`
                    : weather
                      ? `${weather.condition} · Wind ${weather.wind_kmh} km/h`
                      : "Grid mostly normal"}
              </span>
            </div>

            {weather && (
              <button
                type="button"
                onClick={() => setWeatherReplayKey((k) => k + 1)}
                className="sm:hidden inline-flex items-center gap-1 rounded-full bg-slate-900/90 border border-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xl backdrop-blur-md cursor-pointer"
              >
                <span>{weather.emoji}</span>
                <span>{weather.temp_c}°C</span>
              </button>
            )}

            <button
              type="button"
              disabled={togglingDemo}
              onClick={handleToggleDemoData}
              title="Turn Demo Data ON or OFF"
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-extrabold border shadow-xl transition-colors cursor-pointer disabled:opacity-50 ${
                hasDemoOrActiveData
                  ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40 hover:bg-emerald-500/30"
                  : "bg-slate-900/90 text-slate-300 border-white/15 hover:bg-slate-800"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  hasDemoOrActiveData ? "bg-emerald-400" : "bg-slate-500"
                }`}
              />
              <span>Demo: {hasDemoOrActiveData ? "ON" : "OFF"}</span>
            </button>

            <button
              type="button"
              onClick={() => setNoticeOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-extrabold text-slate-950 shadow-xl hover:bg-amber-300 transition-colors cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Paste Notice</span>
              <span className="sm:hidden">Notice</span>
            </button>
          </div>
        </div>

        {/* Scrollable Filter Pills Row (Snap Map style) */}
        <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {(
            [
              { id: "ALL" as const, label: `All (${stats.total})`, dot: "#38bdf8" },
              {
                id: "OUTAGE" as const,
                label: `Outage (${stats.outage})`,
                dot: "#ef4444",
              },
              {
                id: "ESCALATED" as const,
                label: `Escalated (${stats.escalated})`,
                dot: "#991b1b",
              },
              {
                id: "SHUTDOWN" as const,
                label: `Shutdown (${stats.shutdown})`,
                dot: "#f59e0b",
              },
              {
                id: "DISPATCHED" as const,
                label: `Dispatched (${stats.dispatched})`,
                dot: "#3b82f6",
              },
              {
                id: "NORMAL" as const,
                label: `Normal (${stats.normal})`,
                dot: "#22c55e",
              },
            ] as const
          ).map((pill) => {
            const active = statusFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border backdrop-blur-md transition-all cursor-pointer shadow-md ${
                  active
                    ? "bg-white text-slate-950 border-white"
                    : "bg-slate-900/75 text-slate-100 border-white/15 hover:bg-slate-800/90"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: pill.dot }}
                />
                <span>{pill.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Right-side Floating Circular Action Rail (Snap Map style) */}
      <div
        className={`absolute right-3 sm:right-3.5 top-36 sm:top-1/2 sm:-translate-y-1/2 z-20 flex-col gap-2 sm:gap-2.5 ${
          selectedLocality || userLocation ? "hidden sm:flex" : "flex"
        }`}
      >
        <button
          type="button"
          onClick={() =>
            setBasemapMode((m) => (m === "map" ? "satellite" : "map"))
          }
          title={
            basemapMode === "map"
              ? "Switch to Satellite"
              : "Switch to Dark Thermal Map"
          }
          className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-xl backdrop-blur-md transition-all cursor-pointer ${
            basemapMode === "satellite"
              ? "bg-cyan-500 text-slate-950 border-cyan-300"
              : "bg-slate-900/80 text-white border-white/15 hover:bg-slate-800"
          }`}
        >
          <Layers className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={handleLocateMe}
          disabled={locating}
          title="Jump to nearest Jammu locality via GPS"
          className="relative flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-slate-900/80 text-white shadow-xl backdrop-blur-md hover:bg-slate-800 cursor-pointer"
        >
          <LocateFixed
            className={`h-5 w-5 ${locating ? "animate-pulse text-cyan-400" : ""}`}
          />
          <span className="absolute top-0.5 right-0.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-slate-900" />
        </button>

        <button
          type="button"
          onClick={() => setQrOpen(true)}
          title="Share QR code with audience"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-slate-900/80 text-white shadow-xl backdrop-blur-md hover:bg-slate-800 cursor-pointer"
        >
          <QrCode className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => setSlaOpen(true)}
          title="JPDCL SLA & Reliability Leaderboard"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-slate-900/80 text-white shadow-xl backdrop-blur-md hover:bg-slate-800 cursor-pointer"
        >
          <BarChart3 className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={fetchMap}
          title="Refresh grid state"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-slate-900/80 text-white shadow-xl backdrop-blur-md hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {restoreToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 rounded-full bg-emerald-500 text-slate-950 px-4 py-2 text-xs font-extrabold shadow-2xl">
          {restoreToast}
        </div>
      )}

      {/* Mobile Quick Report CTA when no card is open */}
      {!selectedLocality && !userLocation && (
        <div
          className={`sm:hidden fixed left-1/2 -translate-x-1/2 z-30 ${
            isDemo ? "bottom-36" : "bottom-22"
          }`}
        >
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="inline-flex items-center gap-2 rounded-full bg-red-600 px-5 py-3 text-xs font-extrabold text-white shadow-2xl border border-red-400/40 active:scale-95 transition-transform cursor-pointer"
          >
            <Zap className="h-4 w-4 fill-white" />
            <span>{locating ? "Getting GPS..." : "Report Outage (GPS)"}</span>
          </button>
        </div>
      )}

      {/* Selected Locality or Dropped Pin Floating Dark-Glass Card */}
      {(selectedLocality || userLocation) && (
        <div
          className={`absolute left-3 right-3 sm:right-auto sm:left-4 z-30 flex justify-center sm:justify-start ${
            isDemo ? "bottom-40" : "bottom-24"
          }`}
        >
          {selectedLocality ? (
            <LocalityPanel
              selected={selectedLocality}
              onClose={() => setSelectedId(null)}
              onReportComplete={handleReportComplete}
              nowMs={nowMs}
              userLocation={userLocation}
              isWatching={watchedIds.includes(selectedLocality.id)}
              onToggleWatch={handleToggleWatch}
            />
          ) : (
            userLocation && (
              <DroppedPinPanel
                userLocation={userLocation}
                localities={localities}
                onClose={() => setUserLocation(null)}
                onReportComplete={handleReportComplete}
              />
            )
          )}
        </div>
      )}

      {/* Bottom Horizontal Locality Strip (Snap Map avatar rail) */}
      <div
        className={`absolute left-0 right-0 z-20 px-3 flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar ${
          isDemo ? "bottom-16" : "bottom-2"
        }`}
      >
        {localities.map((loc) => {
          const meta = STATUS_META[loc.current_status];
          const isSelected = loc.id === selectedId;
          const initials = loc.name
            .split(" ")
            .slice(0, 2)
            .map((w) => w[0])
            .join("")
            .toUpperCase();

          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => setSelectedId(loc.id)}
              className="shrink-0 flex flex-col items-center gap-1 group cursor-pointer"
            >
              <div
                className={`relative flex h-12 w-12 items-center justify-center rounded-full border-2 text-xs font-extrabold text-white shadow-lg backdrop-blur-md transition-transform ${
                  loc.current_status === "ESCALATED"
                    ? "marker-escalated-pulse"
                    : ""
                } ${
                  isSelected
                    ? "scale-110 bg-white text-slate-950 border-white"
                    : "bg-slate-900/85 hover:scale-105"
                }`}
                style={{
                  borderColor: isSelected ? "#ffffff" : meta.dotColor,
                }}
              >
                {initials}
                <span
                  className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-slate-900"
                  style={{ backgroundColor: meta.dotColor }}
                />
              </div>
              <span
                className={`max-w-[68px] truncate rounded-full px-1.5 py-0.5 text-[10px] font-semibold backdrop-blur-sm ${
                  isSelected
                    ? "bg-white text-slate-950"
                    : "bg-slate-900/75 text-slate-200"
                }`}
              >
                {loc.name}
              </span>
            </button>
          );
        })}
      </div>

      <NoticeParserModal
        open={noticeOpen}
        onClose={() => setNoticeOpen(false)}
        onParsed={fetchMap}
      />

      <QrModal open={qrOpen} onClose={() => setQrOpen(false)} />

      <LeaderboardModal
        open={slaOpen}
        onClose={() => setSlaOpen(false)}
        localities={localities}
        stormRisk={Boolean(weather?.storm_risk)}
        onSelectLocality={(id) => setSelectedId(id)}
      />

      {isDemo && (
        <DemoBar
          onRefresh={fetchMap}
          onSelectGandhiNagar={() => setSelectedId("gandhi-nagar")}
        />
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[#0b1120] text-sm font-semibold text-slate-300">
          Loading BattiGayi Jammu...
        </div>
      }
    >
      <BattiGayiDashboard />
    </Suspense>
  );
}
