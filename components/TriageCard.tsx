"use client";

import { useEffect, useRef, useState } from "react";
import {
  formatImmediateStepsLabel,
  formatNumberForLang,
  type UiStrings,
} from "@/lib/i18n";
import type {
  Language,
  TriageConfidence,
  TriageResult,
  TriageSeverity,
} from "@/lib/triage-types";
import { VoiceOrb } from "@/components/VoiceOrb";
import { useNaturalSpeech } from "@/lib/useNaturalSpeech";

interface TriageCardProps {
  result: TriageResult;
  resultLang: Language;
  lang: Language;
  strings: UiStrings;
  isRegenerating: boolean;
  onRegenerateInCurrentLang: () => void;
  onNewCheck: () => void;
}

function getSeverityStyles(severity: TriageSeverity, needsMoreInfo: boolean) {
  if (needsMoreInfo && severity === "Low") {
    return {
      bg: "var(--severity-mod-bg)",
      border: "var(--severity-mod-border)",
      text: "var(--severity-mod-text)",
    };
  }
  switch (severity) {
    case "Low":
      return {
        bg: "var(--severity-low-bg)",
        border: "var(--severity-low-border)",
        text: "var(--severity-low-text)",
      };
    case "Moderate":
      return {
        bg: "var(--severity-mod-bg)",
        border: "var(--severity-mod-border)",
        text: "var(--severity-mod-text)",
      };
    case "Urgent":
      return {
        bg: "var(--severity-urgent-bg)",
        border: "var(--severity-urgent-border)",
        text: "var(--severity-urgent-text)",
      };
  }
}

function SeverityIcon({
  severity,
  needsMoreInfo,
}: {
  severity: TriageSeverity;
  needsMoreInfo: boolean;
}) {
  if (needsMoreInfo && severity === "Low") {
    return (
      <svg
        aria-hidden="true"
        className="h-5 w-5 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
        <path d="M12 17h.01" />
      </svg>
    );
  }
  if (severity === "Low") {
    return (
      <svg
        aria-hidden="true"
        className="h-5 w-5 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (severity === "Moderate") {
    return (
      <svg
        aria-hidden="true"
        className="h-5 w-5 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      className="h-5 w-5 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </svg>
  );
}

function ConfidenceMeter({
  confidence,
  label,
}: {
  confidence: TriageConfidence;
  label: string;
}) {
  const filledCount = confidence === "High" ? 3 : confidence === "Medium" ? 2 : 1;
  const activeColor =
    confidence === "High"
      ? "var(--accent-primary)"
      : confidence === "Medium"
        ? "var(--accent-earth)"
        : "var(--text-muted)";

  return (
    <div className="inline-flex items-center gap-2">
      <div className="flex items-end gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((bar) => (
          <span
            key={bar}
            className="w-1 rounded-full"
            style={{
              height: `${6 + bar * 3}px`,
              backgroundColor:
                bar <= filledCount ? activeColor : "var(--border-strong)",
            }}
          />
        ))}
      </div>
      <span
        className="text-xs font-semibold"
        style={{ color: "var(--text-secondary)" }}
      >
        {label}
      </span>
    </div>
  );
}

const MAX_TTS_SPEECH_CHARS = 550;

/**
 * Builds a concise spoken summary (~400-550 chars) covering symptoms,
 * possible issue, severity, and immediate steps for fast Gemini TTS generation.
 */
function buildConciseSpeechText(
  result: TriageResult,
  resultLang: Language
): string {
  const isBn = resultLang === "bn";
  const steps = result.immediate_steps
    .map((s) => s.trim().replace(/[।.]+$/, ""))
    .filter(Boolean);

  const issueLine = result.possible_issue.trim().replace(/[।.]+$/, "");
  const symptomLine = result.understood_symptoms.trim().replace(/[।.]+$/, "");
  const vetLine = result.when_to_call_vet_or_officer.trim().replace(/[।.]+$/, "");

  const parts: string[] = [];
  if (isBn) {
    parts.push(`${symptomLine} দেখে মনে হচ্ছে, ${issueLine} হতে পারে।`);
    if (result.severity === "Urgent") {
      parts.push("এটি বেশ জরুরি অবস্থা, তাই দেরি না করে ব্যবস্থা নিন।");
    }
    if (steps[0]) parts.push(`প্রথমেই, ${steps[0]}।`);
    if (steps[1]) parts.push(`পাশাপাশি, ${steps[1]}।`);
    if (steps[2]) parts.push(`আর খেয়াল রাখবেন, ${steps[2]}।`);
    if (vetLine) parts.push(`${vetLine}।`);
  } else {
    parts.push(`Based on what you shared, ${issueLine}.`);
    if (result.severity === "Urgent") {
      parts.push("This looks urgent, so please act right away.");
    }
    if (steps[0]) parts.push(`First, ${steps[0]}.`);
    if (steps[1]) parts.push(`Also, ${steps[1]}.`);
    if (steps[2]) parts.push(`And remember to ${steps[2].charAt(0).toLowerCase()}${steps[2].slice(1)}.`);
    if (vetLine) parts.push(`${vetLine}.`);
  }

  const full = parts.join(" ");
  if (full.length <= MAX_TTS_SPEECH_CHARS) {
    return full;
  }

  const sliced = full.slice(0, MAX_TTS_SPEECH_CHARS);
  const lastBreak = Math.max(
    sliced.lastIndexOf("।"),
    sliced.lastIndexOf("."),
    sliced.lastIndexOf(" ")
  );
  return (lastBreak > 260 ? sliced.slice(0, lastBreak) : sliced).trim();
}

export function TriageCard({
  result,
  resultLang,
  lang,
  strings,
  isRegenerating,
  onRegenerateInCurrentLang,
  onNewCheck,
}: TriageCardProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [feedbackState, setFeedbackState] = useState<
    "idle" | "editing_correction" | "submitting" | "saved_yes" | "saved_correction"
  >("idle");
  const [correctionText, setCorrectionText] = useState("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const {
    status: speechStatus,
    error: speechError,
    audioLevelRef: speechAudioLevelRef,
    toggle: toggleSpeech,
    stop: stopSpeech,
    preload: preloadSpeech,
    clearError: clearSpeechError,
  } = useNaturalSpeech(strings.ttsErrorWarning, strings.ttsQuotaWarning);

  useEffect(() => {
    stopSpeech();
    clearSpeechError();
    headingRef.current?.focus({ preventScroll: true });
    const speechText = buildConciseSpeechText(result, resultLang);
    preloadSpeech(speechText, resultLang);
  }, [result, resultLang, stopSpeech, clearSpeechError, preloadSpeech]);

  useEffect(() => {
    clearSpeechError();
  }, [lang, clearSpeechError]);

  const severityStyles = getSeverityStyles(result.severity, result.needs_more_info);
  const langMismatch = lang !== resultLang;
  const headerLabel =
    result.needs_more_info && result.severity === "Low"
      ? strings.needsMoreInfoHeader
      : strings.severities[result.severity];

  function handleToggleListen() {
    const speechText = buildConciseSpeechText(result, resultLang);
    void toggleSpeech(speechText, resultLang);
  }

  function handleNewCheckClick() {
    stopSpeech();
    onNewCheck();
  }

  async function submitFeedback(isAccurate: boolean, correction?: string) {
    setFeedbackError(null);
    setFeedbackState("submitting");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: result.category,
          observed_symptoms: result.understood_symptoms,
          symptoms: result.understood_symptoms,
          ai_guess: result.possible_issue,
          is_accurate: isAccurate,
          user_correction: correction ?? "",
        }),
      });
      if (!res.ok) {
        throw new Error("Feedback failed");
      }
      setFeedbackState(isAccurate ? "saved_yes" : "saved_correction");
    } catch {
      setFeedbackError(strings.feedbackError);
      setFeedbackState(isAccurate ? "idle" : "editing_correction");
    }
  }

  const showOneHealthBlock =
    result.one_health_alert.is_zoonotic ||
    result.one_health_alert.is_notifiable ||
    Boolean(result.one_health_alert.biosecurity_action);

  const oneHealthHeading = result.one_health_alert.is_zoonotic
    ? strings.zoonoticAlertTitle
    : strings.biosecurityAlertTitle;

  const isPlaying = speechStatus === "playing";
  const isLoadingAudio = speechStatus === "loading";

  return (
    <article className="apple-card animate-card-enter relative flex flex-col overflow-hidden rounded-[24px]">
      {/* Subtle 2px GPU sliding progress bar during language regeneration */}
      {isRegenerating && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden"
          style={{ backgroundColor: "var(--border-subtle)" }}
        >
          <div
            className="animate-regenerating-bar h-full w-2/5 rounded-full"
            style={{ backgroundColor: "var(--accent-primary)" }}
          />
        </div>
      )}

      {/* Language mismatch prompt */}
      {langMismatch && (
        <div
          className="flex items-center justify-between gap-4 border-b px-4 py-3 text-sm"
          style={{
            backgroundColor: "var(--bg-inset)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <span style={{ color: "var(--text-secondary)" }}>
            {strings.langChangedPrompt}
          </span>
          <button
            type="button"
            onClick={onRegenerateInCurrentLang}
            disabled={isRegenerating}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition-transform duration-150 active:scale-[0.97] cursor-pointer disabled:cursor-wait"
            style={{
              backgroundColor: "var(--accent-primary)",
              color: "var(--accent-primary-text)",
            }}
          >
            {isRegenerating && (
              <svg
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="3"
                />
                <path
                  className="opacity-90"
                  fill="currentColor"
                  d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4Z"
                />
              </svg>
            )}
            <span>
              {isRegenerating ? strings.analyzingBtn : strings.regenerateInLangBtn}
            </span>
          </button>
        </div>
      )}

      {/* Top Severity Hero Banner */}
      <div
        className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
        style={{
          backgroundColor: severityStyles.bg,
          color: severityStyles.text,
        }}
      >
        <div className="flex items-center gap-2 text-base font-bold">
          <SeverityIcon
            severity={result.severity}
            needsMoreInfo={result.needs_more_info}
          />
          <span>{headerLabel}</span>
        </div>

        <span
          className="inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-semibold"
          style={{
            backgroundColor: "var(--bg-surface)",
            color: "var(--text-primary)",
          }}
        >
          {strings.categories[result.category]}
        </span>
      </div>

      {/* Main Clinical Body */}
      <div
        className={`flex flex-col gap-6 p-5 sm:p-6 transition-opacity duration-200 ${
          isRegenerating ? "opacity-60" : "opacity-100"
        }`}
      >
        {/* Clinical Summary */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <p
              className="eyebrow-label"
              style={{ color: "var(--text-muted)" }}
            >
              {strings.possibleIssueLabel}
            </p>
            <ConfidenceMeter
              confidence={result.confidence}
              label={strings.confidences[result.confidence]}
            />
          </div>

          <h2
            ref={headingRef}
            tabIndex={-1}
            className="scroll-mt-20 text-2xl font-bold leading-[1.35] focus:outline-none"
            style={{ color: "var(--text-primary)" }}
          >
            {result.possible_issue}
          </h2>

          {result.differential_issues.length > 0 && (
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              <span className="font-semibold" style={{ color: "var(--text-muted)" }}>
                {strings.differentialIssuesLabel}:{" "}
              </span>
              {result.differential_issues.join(" · ")}
            </p>
          )}

          {/* Left-border clinical callout (Apple Health style, zero nested box) */}
          <div
            className="border-l-2 py-1 pl-4"
            style={{ borderColor: "var(--accent-earth)" }}
          >
            <p
              className="text-xs font-semibold"
              style={{ color: "var(--accent-earth)" }}
            >
              {strings.understoodLabel}
            </p>
            <p
              className="mt-0.5 text-sm leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              {result.understood_symptoms}
            </p>
          </div>
        </section>

        {/* Natural Gemini Voice Player */}
        <section className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleToggleListen}
            aria-pressed={isPlaying}
            className="flex min-h-[56px] w-full items-center justify-between gap-4 rounded-2xl px-4 py-3 transition-all duration-150 active:scale-[0.98] cursor-pointer"
            style={{
              backgroundColor: isPlaying
                ? "var(--accent-voice-soft)"
                : "var(--bg-inset)",
            }}
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                style={{
                  backgroundColor: isPlaying
                    ? "var(--accent-voice)"
                    : "var(--accent-primary)",
                  color: isPlaying ? "#ffffff" : "var(--accent-primary-text)",
                }}
              >
                {isLoadingAudio ? (
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin"
                    viewBox="0 0 24 24"
                    fill="none"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="3"
                    />
                    <path
                      className="opacity-90"
                      fill="currentColor"
                      d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4Z"
                    />
                  </svg>
                ) : (
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    {isPlaying ? (
                      <rect x="6" y="6" width="12" height="12" rx="2" />
                    ) : (
                      <polygon points="6 4 20 12 6 20 6 4" />
                    )}
                  </svg>
                )}
              </span>
              <span
                className="text-base font-bold"
                style={{ color: "var(--text-primary)" }}
              >
                {isLoadingAudio
                  ? strings.loadingListenBtn
                  : isPlaying
                    ? strings.playingListenBtn
                    : strings.listenBtn}
              </span>
            </div>

            {isPlaying ? (
              <VoiceOrb
                active
                variant="speaking"
                audioLevelRef={speechAudioLevelRef}
                size="sm"
              />
            ) : (
              <div aria-hidden="true" className="flex h-5 items-center gap-1 pr-1">
                <span
                  className="h-2.5 w-1 rounded-full"
                  style={{ backgroundColor: "var(--text-muted)" }}
                />
                <span
                  className="h-4 w-1 rounded-full"
                  style={{ backgroundColor: "var(--text-muted)" }}
                />
                <span
                  className="h-3 w-1 rounded-full"
                  style={{ backgroundColor: "var(--text-muted)" }}
                />
              </div>
            )}
          </button>

          {speechError && (
            <p
              role="status"
              className="rounded-xl px-4 py-2 text-xs font-medium"
              style={{
                backgroundColor: "var(--severity-mod-bg)",
                color: "var(--severity-mod-text)",
              }}
            >
              {speechError}
            </p>
          )}
        </section>

        {/* Immediate Steps — Apple Health grouped hairline list */}
        <section className="flex flex-col gap-3">
          <h3 className="eyebrow-label" style={{ color: "var(--accent-earth)" }}>
            {formatImmediateStepsLabel(result.immediate_steps.length, lang)}
          </h3>
          <ol
            className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl"
            style={{ backgroundColor: "var(--bg-inset)" }}
          >
            {result.immediate_steps.map((step, idx) => (
              <li
                key={idx}
                className="animate-step-enter flex items-start gap-3 p-4"
                style={{ animationDelay: `${(idx + 1) * 60}ms` }}
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums"
                  style={{
                    backgroundColor: "var(--severity-low-bg)",
                    color: "var(--severity-low-text)",
                  }}
                >
                  {formatNumberForLang(idx + 1, lang)}
                </span>
                <span
                  className="text-base leading-[1.6]"
                  style={{ color: "var(--text-primary)" }}
                >
                  {step}
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* Quick Follow-Up Checks */}
        {result.follow_up_questions.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="eyebrow-label" style={{ color: "var(--text-muted)" }}>
              {strings.followUpQuestionsLabel}
            </h3>
            <ul className="flex flex-col gap-2">
              {result.follow_up_questions.map((q, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-sm leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span
                    aria-hidden="true"
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: "var(--accent-earth)" }}
                  />
                  <span>{q}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Biosecurity / Zoonotic Alert */}
        {showOneHealthBlock && (
          <section
            className="flex flex-col gap-3 rounded-2xl p-4"
            style={{ backgroundColor: "var(--severity-mod-bg)" }}
          >
            <h3
              className="text-sm font-bold"
              style={{ color: "var(--severity-mod-text)" }}
            >
              {oneHealthHeading}
            </h3>
            {result.one_health_alert.biosecurity_action && (
              <p
                className="text-sm leading-relaxed"
                style={{ color: "var(--text-primary)" }}
              >
                {result.one_health_alert.biosecurity_action}
              </p>
            )}
            {result.one_health_alert.is_zoonotic && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <a
                  href="tel:16263"
                  className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl px-4 py-2 text-sm font-bold transition-transform duration-150 active:scale-[0.98]"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--severity-mod-text)",
                  }}
                >
                  {strings.call16263Btn}
                </a>
                <a
                  href="tel:16123"
                  className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl px-4 py-2 text-sm font-bold transition-transform duration-150 active:scale-[0.98]"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--text-primary)",
                  }}
                >
                  {strings.call16123Btn}
                </a>
              </div>
            )}
          </section>
        )}

        {/* When to Call a Vet or Officer */}
        <section
          className="rounded-2xl p-4"
          style={{ backgroundColor: "var(--bg-inset)" }}
        >
          <h3 className="eyebrow-label" style={{ color: "var(--accent-earth)" }}>
            {strings.whenToCallLabel}
          </h3>
          <p
            className="mt-1.5 text-base leading-relaxed"
            style={{ color: "var(--text-primary)" }}
          >
            {result.when_to_call_vet_or_officer}
          </p>
        </section>

        {/* Urgent 16123 Callout */}
        {result.severity === "Urgent" && (
          <section
            className="flex flex-col gap-3 rounded-2xl p-4"
            style={{ backgroundColor: "var(--severity-urgent-bg)" }}
          >
            <div>
              <h3
                className="text-base font-bold"
                style={{ color: "var(--severity-urgent-text)" }}
              >
                {strings.urgentCalloutTitle}
              </h3>
              <p
                className="mt-1 text-sm leading-relaxed"
                style={{ color: "var(--text-primary)" }}
              >
                {strings.urgentCalloutSubtitle}
              </p>
            </div>
            <a
              href="tel:16123"
              className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-[15px] font-bold shadow-lg transition-transform duration-150 active:scale-[0.98] sm:text-base"
              style={{
                backgroundColor: "var(--status-urgent-solid)",
                color: "var(--status-urgent-solid-text)",
              }}
            >
              <svg
                aria-hidden="true"
                className="h-5 w-5 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>{strings.call16123Btn}</span>
            </a>
          </section>
        )}

        {/* Verified Grounding Sources */}
        {result.sources && result.sources.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="eyebrow-label" style={{ color: "var(--text-muted)" }}>
              {strings.sourcesLabel}
            </h3>
            <ul className="flex flex-wrap gap-2">
              {result.sources
                .filter((src) => {
                  try {
                    const parsed = new URL(src.url);
                    return (
                      parsed.protocol === "https:" || parsed.protocol === "http:"
                    );
                  } catch {
                    return false;
                  }
                })
                .map((src, idx) => (
                  <li key={idx}>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium underline underline-offset-2"
                      style={{
                        backgroundColor: "var(--bg-inset)",
                        color: "var(--accent-primary)",
                      }}
                    >
                      <span>{src.title}</span>
                    </a>
                  </li>
                ))}
            </ul>
          </section>
        )}

        {/* Accuracy Feedback Learning Loop */}
        <section
          className="flex flex-col gap-3 rounded-2xl p-4"
          style={{ backgroundColor: "var(--bg-inset)" }}
        >
          {feedbackState === "saved_yes" ? (
            <p
              className="text-sm font-semibold"
              style={{ color: "var(--severity-low-text)" }}
            >
              ✓ {strings.feedbackThanksYes}
            </p>
          ) : feedbackState === "saved_correction" ? (
            <p
              className="text-sm font-semibold"
              style={{ color: "var(--severity-low-text)" }}
            >
              ✓ {strings.feedbackThanksCorrected}
            </p>
          ) : feedbackState === "editing_correction" ||
            feedbackState === "submitting" ? (
            <div className="flex flex-col gap-2">
              <label
                htmlFor="krishiaid-correction-input"
                className="text-sm font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {strings.feedbackCorrectionLabel}
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="krishiaid-correction-input"
                  type="text"
                  maxLength={200}
                  value={correctionText}
                  onChange={(e) => setCorrectionText(e.target.value)}
                  placeholder={strings.feedbackCorrectionPlaceholder}
                  disabled={feedbackState === "submitting"}
                  className="min-h-[44px] flex-1 rounded-xl border px-3 text-sm"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-strong)",
                    color: "var(--text-primary)",
                  }}
                />
                <button
                  type="button"
                  disabled={
                    feedbackState === "submitting" || !correctionText.trim()
                  }
                  onClick={() =>
                    void submitFeedback(false, correctionText.trim())
                  }
                  className="min-h-[44px] shrink-0 rounded-xl px-4 py-2 text-sm font-bold cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent-primary)",
                    color: "var(--accent-primary-text)",
                  }}
                >
                  {strings.feedbackSubmitBtn}
                </button>
              </div>
              {feedbackError && (
                <p
                  className="text-xs font-medium"
                  style={{ color: "var(--severity-urgent-text)" }}
                >
                  {feedbackError}
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span
                className="text-sm font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {strings.feedbackPrompt}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void submitFeedback(true)}
                  className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                  style={{
                    backgroundColor: "var(--severity-low-bg)",
                    color: "var(--severity-low-text)",
                  }}
                >
                  {strings.feedbackYesBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setFeedbackState("editing_correction")}
                  className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold transition-transform duration-150 active:scale-[0.97] cursor-pointer"
                  style={{
                    backgroundColor: "var(--bg-surface-elevated)",
                    color: "var(--text-primary)",
                  }}
                >
                  {strings.feedbackNoBtn}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Secondary New Check Button */}
        <button
          type="button"
          onClick={handleNewCheckClick}
          className="flex min-h-[56px] w-full items-center justify-center rounded-2xl px-4 py-3 text-base font-bold transition-transform duration-150 active:scale-[0.98] cursor-pointer"
          style={{
            backgroundColor: "var(--bg-surface-elevated)",
            color: "var(--text-primary)",
          }}
        >
          {strings.newCheckBtn}
        </button>

        {/* Disclaimer */}
        <p
          className="mx-auto max-w-xs text-center text-xs leading-relaxed text-balance md:max-w-md"
          style={{ color: "var(--text-muted)" }}
        >
          {lang === "en" ? result.disclaimer : strings.disclaimerText}
        </p>
      </div>
    </article>
  );
}
