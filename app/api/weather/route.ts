import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

interface CachedWeather {
  data: {
    temp_c: number;
    wind_kmh: number;
    condition: string;
    emoji: string;
    storm_risk: boolean;
    fallback?: boolean;
    fetched_at: string;
  };
  expiresAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __battigayiWeatherCache: CachedWeather | undefined;
}

function decodeWeatherCode(code: number): {
  label: string;
  emoji: string;
  stormRisk: boolean;
} {
  if (code === 0) return { label: "Clear", emoji: "☀️", stormRisk: false };
  if (code <= 3) return { label: "Cloudy", emoji: "⛅", stormRisk: false };
  if (code === 45 || code === 48)
    return { label: "Fog", emoji: "🌫️", stormRisk: false };
  if (code >= 51 && code <= 67)
    return { label: "Rain", emoji: "🌧️", stormRisk: true };
  if (code >= 71 && code <= 77)
    return { label: "Snow", emoji: "❄️", stormRisk: true };
  if (code >= 80 && code <= 82)
    return { label: "Showers", emoji: "🌦️", stormRisk: true };
  if (code >= 95)
    return { label: "Thunderstorm", emoji: "⛈️", stormRisk: true };
  return { label: "Fair", emoji: "🌤️", stormRisk: false };
}

export async function GET() {
  const now = Date.now();
  if (
    global.__battigayiWeatherCache &&
    global.__battigayiWeatherCache.expiresAt > now
  ) {
    return NextResponse.json(global.__battigayiWeatherCache.data);
  }

  try {
    const url =
      "https://api.open-meteo.com/v1/forecast?latitude=32.7266&longitude=74.8570&current=temperature_2m,weather_code,wind_speed_10m,precipitation&timezone=Asia%2FKolkata";

    const res = await fetch(url, {
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        precipitation?: number;
      };
    };

    const tempC = Math.round(data.current?.temperature_2m ?? 14);
    const code = data.current?.weather_code ?? 1;
    const windKmh = Math.round(data.current?.wind_speed_10m ?? 6);
    const decoded = decodeWeatherCode(code);

    const payload = {
      temp_c: tempC,
      wind_kmh: windKmh,
      condition: decoded.label,
      emoji: decoded.emoji,
      storm_risk: decoded.stormRisk || windKmh >= 28,
      fetched_at: new Date().toISOString(),
    };

    global.__battigayiWeatherCache = {
      data: payload,
      expiresAt: now + 5 * 60 * 1000,
    };

    return NextResponse.json(payload);
  } catch {
    const fallbackPayload = {
      temp_c: 14,
      wind_kmh: 8,
      condition: "Clear",
      emoji: "🌤️",
      storm_risk: false,
      fallback: true,
      fetched_at: new Date().toISOString(),
    };

    // Cache fallback for 60s so offline dev doesn't spam DNS lookups
    global.__battigayiWeatherCache = {
      data: fallbackPayload,
      expiresAt: now + 60 * 1000,
    };

    return NextResponse.json(fallbackPayload);
  }
}
