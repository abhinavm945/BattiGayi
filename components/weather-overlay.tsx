"use client";

import { useEffect, useRef, useState } from "react";

interface WeatherOverlayProps {
  condition: string; // "Rain" | "Showers" | "Thunderstorm" | "Snow" | "Fog" | "Cloudy" | "Clear" | ...
  durationMs?: number;
}

export function WeatherOverlay({
  condition,
  durationMs = 15000,
}: WeatherOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [opacity, setOpacity] = useState(1);

  const lower = condition.toLowerCase();
  const isRain =
    lower.includes("rain") ||
    lower.includes("shower") ||
    lower.includes("thunder");
  const isThunder = lower.includes("thunder");
  const isSnow = lower.includes("snow");
  const active = isRain || isSnow;

  useEffect(() => {
    if (!active) return;
    setOpacity(1);

    const fadeTimer = setTimeout(() => {
      setOpacity(0);
    }, durationMs);

    return () => clearTimeout(fadeTimer);
  }, [active, condition, durationMs]);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const count = isSnow ? 90 : 130;
    const particles = Array.from({ length: count }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      len: isSnow ? Math.random() * 3 + 2 : Math.random() * 24 + 16,
      speedY: isSnow ? Math.random() * 1.4 + 0.6 : Math.random() * 11 + 12,
      speedX: isSnow ? (Math.random() - 0.5) * 0.8 : -2.2,
      alpha: isSnow ? Math.random() * 0.55 + 0.35 : Math.random() * 0.35 + 0.18,
    }));

    let flashAlpha = 0;

    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (isThunder && Math.random() < 0.008) {
        flashAlpha = 0.25;
      }
      if (flashAlpha > 0.01) {
        ctx.fillStyle = `rgba(224, 242, 254, ${flashAlpha})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        flashAlpha *= 0.86;
      }

      for (const p of particles) {
        if (isSnow) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.len, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(241, 245, 249, ${p.alpha})`;
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.speedX * 1.5, p.y + p.len);
          ctx.strokeStyle = `rgba(186, 230, 253, ${p.alpha})`;
          ctx.lineWidth = 1.25;
          ctx.lineCap = "round";
          ctx.stroke();
        }

        p.x += p.speedX;
        p.y += p.speedY;

        if (p.y > canvas.height + 30) {
          p.y = -30;
          p.x = Math.random() * (canvas.width + 80);
        }
        if (p.x < -40) {
          p.x = canvas.width + 20;
        }
      }

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
    };
  }, [active, isSnow, isThunder]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      style={{ opacity }}
      className="pointer-events-none fixed inset-0 z-15 transition-opacity duration-1000"
      aria-hidden="true"
    />
  );
}
