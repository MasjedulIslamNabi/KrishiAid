"use client";

import { useEffect, useRef } from "react";

interface VoiceOrbProps {
  active: boolean;
  variant: "listening" | "speaking";
  audioLevelRef?: React.MutableRefObject<number>;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_PX: Record<"sm" | "md" | "lg", number> = {
  sm: 44,
  md: 64,
  lg: 88,
};

export function VoiceOrb({
  active,
  variant,
  audioLevelRef,
  size = "md",
  className = "",
}: VoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const px = SIZE_PX[size];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(px * dpr);
    canvas.height = Math.round(px * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let frameId = 0;
    let phase = 0;
    let smoothedLevel = 0;

    const primaryRgb =
      variant === "listening" ? "239, 68, 68" : "16, 185, 129";
    const secondaryRgb =
      variant === "listening" ? "245, 158, 11" : "52, 211, 153";
    const coreRgb =
      variant === "listening" ? "254, 202, 202" : "209, 250, 229";

    const draw = () => {
      phase += active ? 0.07 : 0.025;
      const targetLevel = active
        ? Math.max(audioLevelRef?.current ?? 0.25, 0.18 + 0.1 * Math.sin(phase * 1.7))
        : 0.05;
      smoothedLevel += (targetLevel - smoothedLevel) * 0.22;

      ctx.clearRect(0, 0, px, px);
      const cx = px / 2;
      const cy = px / 2;
      const baseR = px * 0.26;
      const amp = active ? px * (0.04 + smoothedLevel * 0.13) : px * 0.015;

      // Outer ambient aura
      const auraGrad = ctx.createRadialGradient(cx, cy, baseR * 0.4, cx, cy, px * 0.49);
      auraGrad.addColorStop(
        0,
        `rgba(${primaryRgb}, ${active ? 0.42 + smoothedLevel * 0.28 : 0.18})`
      );
      auraGrad.addColorStop(
        0.65,
        `rgba(${secondaryRgb}, ${active ? 0.18 + smoothedLevel * 0.16 : 0.06})`
      );
      auraGrad.addColorStop(1, `rgba(${primaryRgb}, 0)`);
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, px * 0.49, 0, Math.PI * 2);
      ctx.fill();

      // Draw 2 harmonic fluid rings
      const rings = [
        { freq: 3, speed: 1, offset: 0, alpha: active ? 0.65 : 0.28, rgb: secondaryRgb },
        { freq: 4, speed: -1.35, offset: 1.4, alpha: active ? 0.85 : 0.4, rgb: primaryRgb },
      ];

      for (const ring of rings) {
        ctx.beginPath();
        const steps = 48;
        for (let i = 0; i <= steps; i++) {
          const theta = (i / steps) * Math.PI * 2;
          const wave = reducedMotion
            ? 0
            : Math.sin(theta * ring.freq + phase * ring.speed + ring.offset) * amp * 0.65 +
              Math.cos(theta * (ring.freq - 1) - phase * 0.9) * amp * 0.35;
          const r = baseR + smoothedLevel * (px * 0.08) + wave;
          const x = cx + Math.cos(theta) * r;
          const y = cy + Math.sin(theta) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = `rgba(${ring.rgb}, ${ring.alpha * 0.45})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${ring.rgb}, ${ring.alpha})`;
        ctx.lineWidth = size === "sm" ? 1.5 : 2;
        ctx.stroke();
      }

      // Luminous inner core
      const coreR = baseR * (0.72 + smoothedLevel * 0.24);
      const coreGrad = ctx.createRadialGradient(
        cx - coreR * 0.22,
        cy - coreR * 0.22,
        1,
        cx,
        cy,
        coreR
      );
      coreGrad.addColorStop(0, `rgba(${coreRgb}, 0.98)`);
      coreGrad.addColorStop(0.55, `rgba(${secondaryRgb}, 0.92)`);
      coreGrad.addColorStop(1, `rgba(${primaryRgb}, 0.95)`);
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();

      if (active && !reducedMotion) {
        frameId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, [active, audioLevelRef, px, size, variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`block shrink-0 ${className}`}
      style={{ width: px, height: px }}
    />
  );
}
