"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { LocalityWithIncident } from "@/lib/types";
import { STATUS_META, formatDurationSince } from "@/lib/status-meta";

const JAMMU_CENTER: [number, number] = [74.872, 32.715];
const JAMMU_DEFAULT_ZOOM = 11.6;
const DARK_STYLE_URL =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

interface JammuMapProps {
  localities: LocalityWithIncident[];
  selectedId: string | null;
  onSelect: (locality: LocalityWithIncident) => void;
  nowMs: number;
  basemapMode: "map" | "satellite";
  userLocation?: { lat: number; lng: number; label?: string; ts: number } | null;
  onMapClick?: (coords: { lat: number; lng: number }) => void;
}

function createCirclePolygon(
  lng: number,
  lat: number,
  radiusKm: number,
  steps = 40
) {
  const coords: [number, number][] = [];
  const distanceX = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const distanceY = radiusKm / 110.574;

  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * (2 * Math.PI);
    coords.push([
      lng + distanceX * Math.cos(theta),
      lat + distanceY * Math.sin(theta),
    ]);
  }

  return {
    type: "Polygon" as const,
    coordinates: [coords],
  };
}

function buildMapGeoJson(localities: LocalityWithIncident[]) {
  const heatmapFeatures: {
    type: "Feature";
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: { weight: number };
  }[] = [];

  for (const loc of localities) {
    // Individual GPS spots get localized thermal weight
    for (const spot of loc.localized_spots ?? []) {
      heatmapFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [spot.lng, spot.lat] },
        properties: {
          weight: loc.current_status === "NORMAL" ? 0.45 : 0.75,
        },
      });
    }

    // Confirmed area-wide incidents get strong thermal core
    if (
      loc.current_status === "OUTAGE" ||
      loc.current_status === "ESCALATED"
    ) {
      heatmapFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [loc.lng, loc.lat] },
        properties: {
          weight: loc.current_status === "ESCALATED" ? 1.2 : 0.95,
        },
      });
    } else if (
      loc.current_status === "SHUTDOWN" ||
      loc.current_status === "DISPATCHED"
    ) {
      heatmapFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [loc.lng, loc.lat] },
        properties: { weight: 0.6 },
      });
    }
  }

  const localizedFeatures = localities.flatMap((loc) =>
    (loc.localized_spots ?? []).map((spot) => ({
      type: "Feature" as const,
      geometry: createCirclePolygon(spot.lng, spot.lat, 0.15),
      properties: {
        localityId: loc.id,
        status: loc.current_status,
      },
    }))
  );

  const areaFeatures = localities
    .filter((loc) => loc.current_status !== "NORMAL")
    .map((loc) => ({
      type: "Feature" as const,
      geometry: createCirclePolygon(loc.lng, loc.lat, 0.75),
      properties: {
        localityId: loc.id,
        status: loc.current_status,
        color: STATUS_META[loc.current_status].dotColor,
      },
    }));

  return {
    heatmap: {
      type: "FeatureCollection" as const,
      features: heatmapFeatures,
    },
    localized: {
      type: "FeatureCollection" as const,
      features: localizedFeatures,
    },
    area: {
      type: "FeatureCollection" as const,
      features: areaFeatures,
    },
  };
}

export function JammuMap({
  localities,
  selectedId,
  onSelect,
  nowMs,
  basemapMode,
  userLocation = null,
  onMapClick,
}: JammuMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  const onMapClickRef = useRef(onMapClick);

  const [mapReady, setMapReady] = useState(false);
  const [bearing, setBearing] = useState(0);

  useEffect(() => {
    onSelectRef.current = onSelect;
    onMapClickRef.current = onMapClick;
  }, [onSelect, onMapClick]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: DARK_STYLE_URL,
      center: JAMMU_CENTER,
      zoom: JAMMU_DEFAULT_ZOOM,
      minZoom: 9.5,
      maxZoom: 16.5,
      pitch: 0,
      maxPitch: 0,
      pitchWithRotate: false,
      attributionControl: false,
    });

    map.on("rotate", () => {
      setBearing(map.getBearing());
    });

    map.on("click", (e) => {
      onMapClickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });

    map.on("load", () => {
      map.addSource("esri-satellite-source", {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        attribution: "Esri World Imagery",
      });

      map.addLayer({
        id: "esri-satellite-layer",
        type: "raster",
        source: "esri-satellite-source",
        layout: { visibility: "none" },
        paint: { "raster-opacity": 0.85 },
      });

      const initialData = buildMapGeoJson(localities);

      // Snap Map style thermal heatmap layer
      map.addSource("outage-heatmap-source", {
        type: "geojson",
        data: initialData.heatmap,
      });

      map.addLayer({
        id: "outage-heatmap-layer",
        type: "heatmap",
        source: "outage-heatmap-source",
        paint: {
          "heatmap-weight": [
            "interpolate",
            ["linear"],
            ["get", "weight"],
            0,
            0,
            1.2,
            1.4,
          ],
          "heatmap-intensity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            9,
            1.1,
            15,
            2.4,
          ],
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(0, 0, 0, 0)",
            0.18,
            "rgba(34, 211, 238, 0.35)",
            0.38,
            "rgba(52, 211, 153, 0.55)",
            0.58,
            "rgba(250, 204, 21, 0.78)",
            0.78,
            "rgba(249, 115, 22, 0.9)",
            1,
            "rgba(239, 68, 68, 0.96)",
          ],
          "heatmap-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            9,
            26,
            12,
            46,
            15,
            72,
          ],
          "heatmap-opacity": 0.88,
        },
      });

      map.addSource("area-zones-source", {
        type: "geojson",
        data: initialData.area,
      });

      map.addLayer({
        id: "area-zones-line",
        type: "line",
        source: "area-zones-source",
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2,
          "line-opacity": 0.65,
        },
      });

      map.addSource("localized-zones-source", {
        type: "geojson",
        data: initialData.localized,
      });

      map.addLayer({
        id: "localized-zones-line",
        type: "line",
        source: "localized-zones-source",
        paint: {
          "line-color": "#fb923c",
          "line-width": 1.5,
          "line-dasharray": [2, 2],
          "line-opacity": 0.85,
        },
      });

      setMapReady(true);
    });

    mapRef.current = map;

    return () => {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getLayer("esri-satellite-layer")) return;
    map.setLayoutProperty(
      "esri-satellite-layer",
      "visibility",
      basemapMode === "satellite" ? "visible" : "none"
    );
  }, [mapReady, basemapMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (mapReady) {
      const geo = buildMapGeoJson(localities);
      (
        map.getSource("outage-heatmap-source") as
          | maplibregl.GeoJSONSource
          | undefined
      )?.setData(geo.heatmap);
      (
        map.getSource("area-zones-source") as
          | maplibregl.GeoJSONSource
          | undefined
      )?.setData(geo.area);
      (
        map.getSource("localized-zones-source") as
          | maplibregl.GeoJSONSource
          | undefined
      )?.setData(geo.localized);
    }

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    for (const loc of localities) {
      const isSelected = loc.id === selectedId;
      const meta = STATUS_META[loc.current_status];
      const isEscalated = loc.current_status === "ESCALATED";
      const isOutage = loc.current_status === "OUTAGE";

      const el = document.createElement("button");
      el.type = "button";
      el.className = `group flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-lg transition-all cursor-pointer border backdrop-blur-md ${
        isEscalated ? "marker-escalated-pulse" : ""
      } ${
        isSelected
          ? "bg-white text-slate-950 border-white ring-4 ring-white/30 scale-110 z-30"
          : "bg-slate-900/80 text-white border-white/15 hover:bg-slate-800/95 hover:border-white/40 z-10"
      }`;

      let extraTag = "";
      if ((isOutage || isEscalated) && loc.active_incident?.started_at) {
        extraTag = `<span class="ml-0.5 font-mono text-[10px] px-1.5 py-0.2 rounded-full ${
          isSelected
            ? "bg-red-600 text-white"
            : "bg-red-500/25 text-red-200 border border-red-400/30"
        }">${formatDurationSince(loc.active_incident.started_at, nowMs)}</span>`;
      } else if (
        loc.current_status === "NORMAL" &&
        loc.recent_outage_reports > 0
      ) {
        extraTag = `<span class="ml-0.5 text-[10px] px-1.5 rounded-full bg-amber-500/25 text-amber-200 border border-amber-400/30">${loc.recent_outage_reports}/5</span>`;
      }

      el.innerHTML = `
        <span class="inline-block h-2.5 w-2.5 rounded-full shrink-0 shadow-sm" style="background-color: ${meta.dotColor}; box-shadow: 0 0 8px ${meta.dotColor}"></span>
        <span class="whitespace-nowrap">${loc.name}</span>
        ${extraTag}
      `;
      el.title = `${loc.name} — ${meta.label}`;
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onSelectRef.current(loc);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([loc.lng, loc.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }
  }, [localities, selectedId, nowMs, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    userMarkerRef.current?.remove();
    userMarkerRef.current = null;
    if (!map || !userLocation) return;

    const el = document.createElement("div");
    el.className =
      "flex items-center gap-1.5 rounded-full border-2 border-white bg-cyan-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 shadow-xl ring-4 ring-cyan-400/35";
    el.innerHTML = `<span class="inline-block h-2 w-2 rounded-full bg-slate-950 animate-ping"></span><span>${userLocation.label || "You"}</span>`;

    userMarkerRef.current = new maplibregl.Marker({
      element: el,
      anchor: "center",
    })
      .setLngLat([userLocation.lng, userLocation.lat])
      .addTo(map);

    map.easeTo({
      center: [userLocation.lng, userLocation.lat],
      zoom: Math.max(map.getZoom(), 14.2),
      duration: 650,
    });
  }, [userLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId) return;
    const loc = localities.find((l) => l.id === selectedId);
    if (!loc) return;
    map.easeTo({
      center: [loc.lng, loc.lat],
      zoom: Math.max(map.getZoom(), 12.8),
      duration: 550,
    });
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleResetNorth = () => {
    mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: 400 });
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b1120]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Compass (Snap Map style bottom-right above carousel) */}
      <button
        type="button"
        onClick={handleResetNorth}
        title="Reset map to North Up"
        aria-label="Align map North Up"
        className="absolute bottom-24 right-3 sm:right-3.5 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-slate-900/80 shadow-lg backdrop-blur-md hover:bg-slate-800 active:scale-95 transition-transform cursor-pointer"
      >
        <svg
          viewBox="0 0 36 36"
          className="h-6 w-6 transition-transform duration-150"
          style={{ transform: `rotate(${-bearing}deg)` }}
          aria-hidden="true"
        >
          <polygon points="18,4 23,18 18,16 13,18" fill="#ef4444" />
          <polygon points="18,32 23,18 18,20 13,18" fill="#94a3b8" />
          <circle
            cx="18"
            cy="18"
            r="2.2"
            fill="#0f172a"
            stroke="#e2e8f0"
            strokeWidth="1"
          />
        </svg>
      </button>
    </div>
  );
}
