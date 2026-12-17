"use client";

import { useEffect, useRef, useState } from "react";
import type { UiStrings } from "@/lib/i18n";
import type { Language } from "@/lib/triage-types";

interface InteractiveTriageLoaderProps {
  lang: Language;
  strings: UiStrings;
  loadingSeconds: number;
  loadingStageIndex: number;
  hasPhoto: boolean;
  photoPreviewUrl: string | null;
  onCancel: () => void;
  formatTimer: (seconds: number, lang: Language) => string;
  formatNumber: (value: number, lang: Language) => string;
}

interface BioNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  warm: boolean;
}

interface RippleWave {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  applied?: boolean;
}

const STAGE_SHORT_LABELS: Record<Language, [string, string, string, string]> = {
  bn: ["১. ছবি/লক্ষণ", "২. লাইভ সার্চ", "৩. নিরাপত্তা", "৪. পরামর্শ"],
  en: ["1. Vision", "2. Search", "3. Critic", "4. Format"],
};

export function InteractiveTriageLoader({
  lang,
  strings,
  loadingSeconds,
  loadingStageIndex,
  hasPhoto,
  photoPreviewUrl,
  onCancel,
  formatTimer,
  formatNumber,
}: InteractiveTriageLoaderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const ripplesRef = useRef<RippleWave[]>([]);
  const nodesRef = useRef<BioNode[]>([]);

  const [pulseCount, setPulseCount] = useState(0);
  const [manualStage, setManualStage] = useState<number | null>(null);
  const [tipIndex, setTipIndex] = useState(0);

  const inspectedStage = manualStage ?? loadingStageIndex;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const computed = getComputedStyle(document.documentElement);
    const primaryColor =
      computed.getPropertyValue("--accent-primary").trim() || "#10b981";
    const earthColor =
      computed.getPropertyValue("--accent-earth").trim() || "#d97706";

    let width = canvas.clientWidth || 340;
    let height = canvas.clientHeight || 176;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = canvas.clientWidth || 340;
      height = canvas.clientHeight || 176;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    if (nodesRef.current.length === 0) {
      nodesRef.current = Array.from({ length: 22 }, (_, i) => ({
        x: ((i * 53) % Math.max(width - 24, 100)) + 12,
        y: ((i * 37) % Math.max(height - 24, 80)) + 12,
        vx: ((i % 2 === 0 ? 1 : -1) * (0.35 + (i % 4) * 0.14)),
        vy: ((i % 3 === 0 ? 1 : -1) * (0.28 + (i % 5) * 0.11)),
        radius: 2 + (i % 3) * 0.85,
        phase: i * 0.6,
        warm: i % 4 === 0,
      }));
    }

    let frameId = 0;
    let tick = 0;

    const drawFrame = () => {
      tick += 0.025;
      ctx.clearRect(0, 0, width, height);

      // Subtle radar sweep sector
      const cx = width / 2;
      const cy = height / 2;
      if (!reducedMotion) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tick * 1.15);
        const sweepGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, Math.max(width, height) * 0.52);
        sweepGrad.addColorStop(0, "rgba(16, 185, 129, 0.22)");
        sweepGrad.addColorStop(1, "rgba(16, 185, 129, 0)");
        ctx.fillStyle = sweepGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, Math.max(width, height) * 0.52, -0.35, 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const nodes = nodesRef.current;
      const ptr = pointerRef.current;

      // Update node positions & pointer attraction
      for (const node of nodes) {
        if (!reducedMotion) {
          node.x += node.vx;
          node.y += node.vy;

          if (node.x < 10 || node.x > width - 10) node.vx *= -1;
          if (node.y < 10 || node.y > height - 10) node.vy *= -1;
          node.x = Math.max(10, Math.min(width - 10, node.x));
          node.y = Math.max(10, Math.min(height - 10, node.y));

          if (ptr.active) {
            const dx = ptr.x - node.x;
            const dy = ptr.y - node.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 8 && dist < 110) {
              node.x += (dx / dist) * 0.9;
              node.y += (dy / dist) * 0.9;
            }
          }
        }
      }

      // Draw constellation links
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist < 78) {
            const alpha = (1 - dist / 78) * 0.34;
            ctx.strokeStyle =
              a.warm || b.warm
                ? `rgba(217, 119, 6, ${alpha})`
                : `rgba(16, 185, 129, ${alpha})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        // Link to active pointer
        if (ptr.active) {
          const a = nodes[i];
          const pDist = Math.hypot(a.x - ptr.x, a.y - ptr.y);
          if (pDist < 96) {
            ctx.strokeStyle = `rgba(16, 185, 129, ${(1 - pDist / 96) * 0.65})`;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(ptr.x, ptr.y);
            ctx.stroke();
          }
        }
      }

      // Draw nodes
      for (const node of nodes) {
        const pulse = reducedMotion
          ? 1
          : 0.8 + 0.35 * Math.sin(tick * 2.4 + node.phase);
        ctx.fillStyle = node.warm ? earthColor : primaryColor;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Draw expanding tap ripples & apply one-shot scatter push
      const ripples = ripplesRef.current;
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        if (!r.applied) {
          r.applied = true;
          for (const node of nodes) {
            const dx = node.x - r.x;
            const dy = node.y - r.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 1 && dist < 110) {
              const push = ((110 - dist) / 110) * 2.4;
              node.vx = (dx / dist) * push;
              node.vy = (dy / dist) * push;
            }
          }
        }
        r.radius += 3.2;
        r.alpha *= 0.94;
        ctx.strokeStyle = `rgba(16, 185, 129, ${r.alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.stroke();
        if (r.alpha < 0.04) {
          ripples.splice(i, 1);
        }
      }

      if (!reducedMotion) {
        frameId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    window.addEventListener("resize", resize);

    return () => {
      window.removeEventListener("resize", resize);
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, []);

  function updatePointer(clientX: number, clientY: number, active: boolean) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    pointerRef.current = {
      x: clientX - rect.left,
      y: clientY - rect.top,
      active,
    };
  }

  function handleCanvasPulse(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    ripplesRef.current.push({ x, y, radius: 6, alpha: 0.9 });
    setPulseCount((c) => c + 1);
  }

  const stageLabel =
    inspectedStage === 0 && !hasPhoto
      ? strings.analyzingStageNoPhoto
      : strings.analyzingStages[inspectedStage];

  return (
    <section
      role="status"
      aria-live="polite"
      className="apple-card animate-card-enter mx-auto flex w-full max-w-lg flex-col gap-4 rounded-[24px] p-4 sm:p-6"
    >
      {/* Header Row: Title + Timer + Pulse Counter */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 rounded-full animate-pulse"
            style={{
              backgroundColor: "var(--accent-primary)",
              boxShadow: "0 0 10px var(--accent-primary-glow)",
            }}
          />
          <h2
            className="truncate text-lg font-bold"
            style={{ color: "var(--text-primary)" }}
          >
            {strings.analyzingBtn}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {pulseCount > 0 && (
            <span
              className="rounded-full px-2.5 py-1 text-xs font-bold tabular-nums"
              style={{
                backgroundColor: "var(--accent-primary-soft)",
                color: "var(--accent-primary)",
              }}
            >
              ⚡ {formatNumber(pulseCount, lang)} {strings.loaderPulseLabel}
            </span>
          )}
          <span
            className="rounded-full px-3 py-1 text-xs font-semibold tabular-nums"
            style={{
              backgroundColor: "var(--bg-inset)",
              color: "var(--text-secondary)",
            }}
          >
            {formatTimer(loadingSeconds, lang)}
          </span>
        </div>
      </div>

      {/* Interactive Neural Radar Stage */}
      <div
        className="relative h-44 w-full overflow-hidden rounded-2xl border select-none touch-none"
        style={{
          backgroundColor: "var(--bg-inset)",
          borderColor: "var(--accent-primary-border)",
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerMove={(e) => updatePointer(e.clientX, e.clientY, true)}
          onPointerLeave={() => {
            pointerRef.current.active = false;
          }}
          onPointerDown={(e) => {
            updatePointer(e.clientX, e.clientY, true);
            handleCanvasPulse(e.clientX, e.clientY);
          }}
          className="block h-full w-full cursor-crosshair"
          aria-label={strings.loaderTouchHint}
        />

        {/* Center Floating Photo Lens or Orbital Core */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {photoPreviewUrl ? (
            <div
              className="relative h-20 w-20 overflow-hidden rounded-2xl border-2 shadow-lg"
              style={{
                borderColor: "var(--accent-primary)",
                boxShadow: "0 0 24px var(--accent-primary-glow)",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoPreviewUrl}
                alt=""
                className="h-full w-full object-cover opacity-90"
              />
              <span
                aria-hidden="true"
                className="animate-laser-sweep absolute inset-x-0 top-0 h-1.5"
                style={{
                  background:
                    "linear-gradient(90deg, transparent, var(--accent-primary), transparent)",
                }}
              />
            </div>
          ) : (
            <div className="relative flex h-16 w-16 items-center justify-center">
              <span
                aria-hidden="true"
                className="animate-orbit-cw absolute inset-0 rounded-full border-2 border-dashed"
                style={{ borderColor: "var(--accent-primary)", opacity: 0.6 }}
              />
              <span
                aria-hidden="true"
                className="animate-orbit-ccw absolute inset-2 rounded-full border-2 border-transparent"
                style={{
                  borderTopColor: "var(--accent-primary)",
                  borderRightColor: "var(--accent-earth)",
                }}
              />
              <span
                aria-hidden="true"
                className="h-3.5 w-3.5 rounded-full"
                style={{
                  backgroundColor: "var(--accent-primary)",
                  boxShadow: "0 0 14px var(--accent-primary-glow)",
                }}
              />
            </div>
          )}
        </div>

        {/* Bottom Interactive Hint Pill */}
        <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center px-3">
          <span
            className="rounded-full px-3 py-1 text-[11px] font-medium backdrop-blur-sm"
            style={{
              backgroundColor: "var(--bg-surface)",
              color: "var(--text-secondary)",
              opacity: 0.9,
            }}
          >
            {strings.loaderTouchHint}
          </span>
        </div>
      </div>

      {/* Interactive 4-Agent Command Deck (Tappable Pills) */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[0, 1, 2, 3].map((step) => {
          const isDone = step < loadingStageIndex;
          const isRunning = step === loadingStageIndex;
          const isInspected = step === inspectedStage;
          return (
            <button
              key={step}
              type="button"
              onClick={() =>
                setManualStage((prev) => (prev === step ? null : step))
              }
              aria-pressed={isInspected}
              className="relative flex min-h-[44px] cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-xl border px-3 py-2 text-left transition-all duration-200"
              style={{
                backgroundColor: isInspected
                  ? "var(--accent-primary-soft)"
                  : "var(--bg-inset)",
                borderColor: isInspected
                  ? "var(--accent-primary)"
                  : "var(--border-subtle)",
              }}
            >
              {isRunning && (
                <span
                  aria-hidden="true"
                  className="animate-regenerating-bar absolute inset-x-0 top-0 h-0.5 w-1/2 rounded-full"
                  style={{ backgroundColor: "var(--accent-primary)" }}
                />
              )}
              <span
                className="truncate text-xs font-bold"
                style={{
                  color:
                    isDone || isRunning || isInspected
                      ? "var(--text-primary)"
                      : "var(--text-muted)",
                }}
              >
                {STAGE_SHORT_LABELS[lang][step]}
              </span>
              <span
                aria-hidden="true"
                className="shrink-0 text-xs font-bold"
                style={{
                  color: isDone
                    ? "var(--accent-primary)"
                    : isRunning
                      ? "var(--accent-earth)"
                      : "var(--text-muted)",
                }}
              >
                {isDone ? "✓" : isRunning ? "●" : "○"}
              </span>
            </button>
          );
        })}
      </div>

      {/* Live Inspected Agent Telemetry Box */}
      <div
        key={inspectedStage}
        className="animate-step-enter flex flex-col gap-1 rounded-2xl border px-4 py-3 text-left"
        style={{
          backgroundColor: "var(--bg-inset)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-xs font-bold"
            style={{ color: "var(--accent-primary)" }}
          >
            {stageLabel}
          </span>
          {inspectedStage === loadingStageIndex && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-bold"
              style={{
                backgroundColor: "var(--bg-surface)",
                color: "var(--accent-primary)",
              }}
            >
              {strings.analyzingRunningBadge}
            </span>
          )}
        </div>
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          {strings.loaderAgentDetails[inspectedStage]}
        </p>
      </div>

      {/* Interactive Tap-to-Cycle Field Tip */}
      <button
        type="button"
        onClick={() => setTipIndex((i) => (i + 1) % strings.loaderTips.length)}
        className="flex min-h-[44px] w-full cursor-pointer flex-col gap-1 rounded-2xl border px-4 py-3 text-left transition-colors duration-200"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <span
          className="text-[11px] font-bold"
          style={{ color: "var(--accent-earth)" }}
        >
          💡 {strings.loaderTipLabel}
        </span>
        <span
          key={tipIndex}
          className="animate-step-enter text-xs leading-relaxed"
          style={{ color: "var(--text-secondary)" }}
        >
          {strings.loaderTips[tipIndex]}
        </span>
      </button>

      {/* Cancel Button */}
      <button
        type="button"
        onClick={onCancel}
        className="min-h-[44px] w-full cursor-pointer rounded-2xl border px-6 py-2.5 text-sm font-semibold transition-colors"
        style={{
          borderColor: "var(--border-subtle)",
          color: "var(--text-secondary)",
          backgroundColor: "transparent",
        }}
      >
        {strings.cancelBtn}
      </button>
    </section>
  );
}
