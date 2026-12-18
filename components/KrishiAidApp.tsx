"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { InteractiveTriageLoader } from "@/components/InteractiveTriageLoader";
import { TriageCard } from "@/components/TriageCard";
import { VoiceOrb } from "@/components/VoiceOrb";
import {
  formatNumberForLang,
  type QuickSubjectId,
  STRINGS,
  type UiStrings,
} from "@/lib/i18n";
import { compressImageForUpload } from "@/lib/image-resize";
import type { Language, TriageResult } from "@/lib/triage-types";
import { useAudioRecorder } from "@/lib/useAudioRecorder";
import { useNaturalSpeech } from "@/lib/useNaturalSpeech";

const LANG_STORAGE_KEY = "krishiaid_lang";
const LANG_CHANGE_EVENT = "krishiaid-lang-change";
const THEME_STORAGE_KEY = "krishiaid_theme";
const THEME_CHANGE_EVENT = "krishiaid-theme-change";
const MAX_RECORDING_SECONDS = 60;
const MAX_NOTES_LENGTH = 500;

type DemoSampleId = "rice_blast" | "potato_blight" | "cattle_lsd";

const DEMO_SAMPLES: Record<
  DemoSampleId,
  {
    path: string;
    fileName: string;
    subject: QuickSubjectId;
    noteBn: string;
    noteEn: string;
  }
> = {
  rice_blast: {
    path: "/samples/rice_blast.jpg",
    fileName: "rice_blast.jpg",
    subject: "rice",
    noteBn: "ধানের পাতায় চোখের মতো মাঝখানে সাদা ও চারপাশে বাদামি দাগ দেখা যাচ্ছে",
    noteEn: "Diamond-shaped gray-white lesions with brown borders on rice leaves",
  },
  potato_blight: {
    path: "/samples/potato_late_blight.jpg",
    fileName: "potato_late_blight.jpg",
    subject: "veg",
    noteBn: "আলু গাছের পাতা কালচে হয়ে পচে যাচ্ছে, কুয়াশায় দ্রুত ছড়াচ্ছে",
    noteEn: "Water-soaked dark brown-black lesions spreading fast on potato leaves",
  },
  cattle_lsd: {
    path: "/samples/cattle_lsd.jpg",
    fileName: "cattle_lsd.jpg",
    subject: "cow",
    noteBn: "গরুর গায়ে গোল গোল গুটি বা চাকা উঠেছে এবং জ্বর আছে",
    noteEn: "Firm raised round skin nodules across cattle neck and body with fever",
  },
};

type ThemeMode = "dark" | "light";

type SubmitErrorKind =
  | "timeout"
  | "network"
  | "too_large"
  | "generic"
  | { custom: string }
  | null;

function resolveSubmitErrorMessage(
  kind: Exclude<SubmitErrorKind, null>,
  strings: UiStrings
): string {
  if (typeof kind === "object") return kind.custom;
  switch (kind) {
    case "timeout":
      return strings.timeoutError;
    case "network":
      return strings.networkError;
    case "too_large":
      return strings.tooLargeError;
    case "generic":
      return strings.genericError;
  }
}

const WAVEFORM_BAR_HEIGHTS = [
  32, 54, 42, 76, 88, 60, 44, 82, 96, 68, 48, 72,
  86, 56, 38, 66, 90, 62, 45, 74, 52, 64, 40, 30,
];

function subscribeToLang(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(LANG_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(LANG_CHANGE_EVENT, callback);
  };
}

function getLangSnapshot(): Language {
  try {
    return window.localStorage.getItem(LANG_STORAGE_KEY) === "en" ? "en" : "bn";
  } catch {
    return "bn";
  }
}

function getLangServerSnapshot(): Language {
  return "bn";
}

function subscribeToTheme(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_CHANGE_EVENT, callback);
  };
}

function getThemeSnapshot(): ThemeMode {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark"
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

function getThemeServerSnapshot(): ThemeMode {
  return "light";
}

function formatTimer(seconds: number, lang: Language): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  const raw = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return formatNumberForLang(raw, lang);
}

function BrandLogo() {
  return (
    <div
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm"
      style={{
        background: "var(--logo-bg)",
        color: "var(--logo-text)",
      }}
    >
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
        <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
      </svg>
    </div>
  );
}

function SubjectIcon({ id }: { id: QuickSubjectId }) {
  switch (id) {
    case "cow":
      return (
        <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 7c0-2 2-3 2-3l2 2h8l2-2s2 1 2 3c0 2-1.5 3-1.5 3l.5 5a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3l.5-5S4 9 4 7Z" />
          <circle cx="9.5" cy="11.5" r="0.8" fill="currentColor" />
          <circle cx="14.5" cy="11.5" r="0.8" fill="currentColor" />
        </svg>
      );
    case "goat":
      return (
        <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 4c-1 2-1 4 0 5l-2 2 2 6a3 3 0 0 0 3 2h4a3 3 0 0 0 3-2l2-6-2-2c1-1 1-3 0-5" />
          <path d="M9 19v2M15 19v2" />
        </svg>
      );
    case "poultry":
      return (
        <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 4a4 4 0 0 1 4 4v2a5 5 0 0 1-5 5H8a4 4 0 0 1-4-4V9a5 5 0 0 1 5-5h3Z" />
          <path d="m16 8 3 1-3 2M10 15v5M13 15v5" />
        </svg>
      );
    case "rice":
      return (
        <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22V8" />
          <path d="M12 8c-2.5 0-4-1.5-4-4 2.5 0 4 1.5 4 4Z" />
          <path d="M12 12c2.5 0 4-1.5 4-4-2.5 0-4 1.5-4 4Z" />
          <path d="M12 16c-2.5 0-4-1.5-4-4 2.5 0 4 1.5 4 4Z" />
        </svg>
      );
    case "veg":
      return (
        <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 6c-4 0-7 3-7 7a7 7 0 0 0 14 0c0-4-3-7-7-7Z" />
          <path d="M12 6V3" />
        </svg>
      );
  }
}

interface VoicePreviewPlayerProps {
  src: string;
  recordedDuration: number;
  lang: Language;
  strings: UiStrings;
  onRerecord: () => void;
  onDelete: () => void;
}

function VoicePreviewPlayer({
  src,
  recordedDuration,
  lang,
  strings,
  onRerecord,
  onDelete,
}: VoicePreviewPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(recordedDuration);
  const [currentTime, setCurrentTime] = useState(0);

  function handleTogglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      void el.play().then(
        () => setIsPlaying(true),
        () => setIsPlaying(false)
      );
    }
  }

  function seekToRatio(ratio: number) {
    const el = audioRef.current;
    const clamped = Math.max(0, Math.min(1, ratio));
    const total =
      el && Number.isFinite(el.duration) && el.duration > 0
        ? el.duration
        : duration;
    if (!el || !total) return;
    el.currentTime = clamped * total;
    setCurrentTime(el.currentTime);
  }

  const effectiveDuration = duration > 0 ? duration : recordedDuration;
  const progress =
    effectiveDuration > 0 ? Math.min(1, currentTime / effectiveDuration) : 0;
  const progressPercent = Math.round(progress * 100);

  return (
    <div className="apple-card flex flex-col gap-3 rounded-[22px] p-4">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setIsPlaying(false)}
        className="sr-only"
        aria-label={strings.voicePreviewAudioLabel}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? strings.pauseVoiceBtn : strings.playVoiceBtn}
          className="flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full transition-transform duration-150 active:scale-[0.95] cursor-pointer"
          style={{
            backgroundColor: "var(--accent-voice)",
            color: "#ffffff",
          }}
        >
          <svg
            aria-hidden="true"
            className="h-4 w-4"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            {isPlaying ? (
              <rect x="6" y="5" width="4" height="14" rx="1" />
            ) : (
              <polygon points="7 4 20 12 7 20 7 4" />
            )}
            {isPlaying && <rect x="14" y="5" width="4" height="14" rx="1" />}
          </svg>
        </button>

        <div
          role="slider"
          tabIndex={0}
          aria-label={strings.seekVoiceSliderLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPercent}
          aria-valuetext={`${formatTimer(currentTime, lang)} / ${formatTimer(effectiveDuration, lang)}`}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width > 0) {
              seekToRatio((e.clientX - rect.left) / rect.width);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              seekToRatio(progress + 0.05);
            } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              seekToRatio(progress - 0.05);
            } else if (e.key === "Home") {
              e.preventDefault();
              seekToRatio(0);
            } else if (e.key === "End") {
              e.preventDefault();
              seekToRatio(1);
            }
          }}
          className="flex h-11 min-h-[44px] flex-1 cursor-pointer items-center gap-[3px] px-1"
        >
          {WAVEFORM_BAR_HEIGHTS.map((pct, idx) => {
            const barRatio = (idx + 0.5) / WAVEFORM_BAR_HEIGHTS.length;
            const isPlayed = barRatio <= progress;
            return (
              <span
                key={idx}
                aria-hidden="true"
                className="flex-1 rounded-full transition-colors duration-150"
                style={{
                  height: `${Math.round((pct / 100) * 28)}px`,
                  backgroundColor: isPlayed
                    ? "var(--accent-voice)"
                    : "var(--border-strong)",
                }}
              />
            );
          })}
        </div>

        <span
          className="shrink-0 text-xs font-semibold tabular-nums"
          style={{ color: "var(--text-secondary)" }}
        >
          {formatTimer(
            isPlaying ? currentTime : effectiveDuration,
            lang
          )}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRerecord}
          className="min-h-[44px] flex-1 rounded-xl px-3 py-2 text-xs font-bold transition-transform duration-150 active:scale-[0.98] cursor-pointer"
          style={{
            backgroundColor: "var(--bg-inset)",
            color: "var(--text-primary)",
          }}
        >
          {strings.rerecordBtn}
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="min-h-[44px] flex-1 rounded-xl px-3 py-2 text-xs font-bold transition-transform duration-150 active:scale-[0.98] cursor-pointer"
          style={{
            backgroundColor: "var(--severity-urgent-bg)",
            color: "var(--severity-urgent-text)",
          }}
        >
          {strings.deleteAudioBtn}
        </button>
      </div>
    </div>
  );
}

const SUBJECT_IDS: QuickSubjectId[] = ["cow", "goat", "poultry", "rice", "veg"];

export function KrishiAidApp() {
  const lang = useSyncExternalStore(
    subscribeToLang,
    getLangSnapshot,
    getLangServerSnapshot
  );
  const theme = useSyncExternalStore(
    subscribeToTheme,
    getThemeSnapshot,
    getThemeServerSnapshot
  );

  const [selectedSubject, setSelectedSubject] = useState<QuickSubjectId | null>(
    null
  );
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [hasPhotoError, setHasPhotoError] = useState(false);

  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingStageIndex, setLoadingStageIndex] = useState(0);
  const [loadingSeconds, setLoadingSeconds] = useState(0);
  const [submitErrorKind, setSubmitErrorKind] = useState<SubmitErrorKind>(null);
  const [result, setResult] = useState<TriageResult | null>(null);
  const [resultLang, setResultLang] = useState<Language>("bn");

  const strings = STRINGS[lang];

  const {
    status: guideStatus,
    error: guideError,
    audioLevelRef: guideAudioLevelRef,
    toggle: toggleGuide,
    stop: stopGuide,
    clearError: clearGuideError,
  } = useNaturalSpeech(strings.ttsErrorWarning, strings.ttsQuotaWarning);

  const {
    audioBlob,
    audioPreviewUrl,
    isRecording,
    recordingSeconds,
    micError,
    audioLevelRef: micAudioLevelRef,
    toggleRecording,
    deleteAudio,
    clearMicError,
  } = useAudioRecorder({
    maxDurationSeconds: MAX_RECORDING_SECONDS,
    messages: {
      unsupported: strings.micUnsupportedError,
      denied: strings.micDeniedError,
      emptyRecording: strings.micEmptyRecordingError,
      recordError: strings.micRecordError,
    },
    onRecordingStart: () => setSubmitErrorKind(null),
  });

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const photoRequestIdRef = useRef(0);
  const formHeadingRef = useRef<HTMLHeadingElement>(null);
  const prevResultRef = useRef<TriageResult | null>(null);
  const resultCacheRef = useRef<Partial<Record<Language, TriageResult>>>({});

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title =
      lang === "bn"
        ? "কৃষি-এইড — কৃষি ও পশু সহায়তা"
        : "KrishiAid — Farm & Vet Triage";
  }, [lang]);

  useEffect(() => {
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (theme === "light") {
      document.documentElement.setAttribute("data-theme", "light");
      metaTheme?.setAttribute("content", "#f5efe6");
    } else {
      document.documentElement.removeAttribute("data-theme");
      metaTheme?.setAttribute("content", "#0d1913");
    }
  }, [theme]);

  useEffect(() => {
    if (result) {
      window.scrollTo({ top: 0, behavior: "instant" });
    } else if (prevResultRef.current && !result) {
      window.scrollTo({ top: 0, behavior: "instant" });
      formHeadingRef.current?.focus({ preventScroll: true });
    }
    prevResultRef.current = result;
  }, [result]);

  useEffect(() => {
    if (!isSubmitting) return;
    const secId = setInterval(() => {
      setLoadingSeconds((prev) => prev + 1);
    }, 1000);
    const stageId = setInterval(() => {
      setLoadingStageIndex((prev) => (prev < 3 ? prev + 1 : 3));
    }, 2600);
    return () => {
      clearInterval(secId);
      clearInterval(stageId);
    };
  }, [isSubmitting]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  function handleLanguageChange(nextLang: Language) {
    if (nextLang === lang) return;
    stopGuide();
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
      window.dispatchEvent(new Event(LANG_CHANGE_EVENT));
    } catch {
      // Ignore storage errors
    }

    if (result) {
      if (nextLang === resultLang) {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        setIsSubmitting(false);
        return;
      }
      const cached = resultCacheRef.current[nextLang];
      if (cached) {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        setIsSubmitting(false);
        setResultLang(nextLang);
        setResult(cached);
      } else {
        void runTriage(nextLang, result);
      }
    }
  }

  function handleToggleTheme() {
    const nextTheme: ThemeMode = theme === "dark" ? "light" : "dark";
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
    } catch {
      // Ignore storage errors
    }
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const requestId = ++photoRequestIdRef.current;
    setHasPhotoError(false);
    setSubmitErrorKind(null);
    setIsCompressingPhoto(true);
    try {
      const compressed = await compressImageForUpload(file);
      if (requestId !== photoRequestIdRef.current) return;
      const url = URL.createObjectURL(compressed);
      setPhotoFile(compressed);
      setPhotoPreviewUrl(url);
    } catch {
      if (requestId !== photoRequestIdRef.current) return;
      setHasPhotoError(true);
    } finally {
      if (requestId === photoRequestIdRef.current) {
        setIsCompressingPhoto(false);
      }
    }
  }

  function handleRemovePhoto() {
    photoRequestIdRef.current++;
    setIsCompressingPhoto(false);
    setHasPhotoError(false);
    setSubmitErrorKind(null);
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
  }

  function handleDeleteAudio() {
    deleteAudio();
    setSubmitErrorKind(null);
  }

  const hasAnyInput = Boolean(photoFile || audioBlob || notes.trim().length > 0);
  const canSubmit =
    hasAnyInput && !isSubmitting && !isRecording && !isCompressingPhoto;

  async function runTriage(
    targetLang: Language,
    existingResultToTranslate?: TriageResult,
    override?: {
      imageFile?: File;
      subject?: QuickSubjectId;
      text?: string;
    }
  ) {
    if (
      (!existingResultToTranslate && !override && !hasAnyInput) ||
      isSubmitting ||
      isRecording ||
      isCompressingPhoto
    ) {
      return;
    }

    stopGuide();
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 55000);

    setLoadingStageIndex(0);
    setLoadingSeconds(0);
    setIsSubmitting(true);
    setSubmitErrorKind(null);

    try {
      const formData = new FormData();
      formData.append("lang", targetLang);

      if (existingResultToTranslate) {
        formData.append(
          "existing_result",
          JSON.stringify(existingResultToTranslate)
        );
      } else {
        const activeImage = override?.imageFile ?? photoFile;
        const activeSubject = override?.subject ?? selectedSubject;
        const activeText = (override?.text ?? notes).trim();

        if (activeImage) {
          formData.append("image", activeImage, activeImage.name || "photo.jpg");
        }
        if (!override && audioBlob) {
          const ext = audioBlob.type.includes("mp4") ? "m4a" : "webm";
          formData.append("audio", audioBlob, `voice.${ext}`);
        }
        if (activeSubject) {
          formData.append(
            "subject",
            STRINGS[targetLang].subjects[activeSubject].contextTag
          );
        }
        if (activeText) {
          formData.append("text", activeText.slice(0, MAX_NOTES_LENGTH));
        }
      }

      const res = await fetch("/api/triage", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 413 || data?.code === "FILE_TOO_LARGE") {
          setSubmitErrorKind("too_large");
          return;
        }
        if (res.status >= 500 || data?.code === "AI_ERROR") {
          setSubmitErrorKind("generic");
          return;
        }
        if (typeof data?.error === "string" && data.error.trim()) {
          setSubmitErrorKind({ custom: data.error });
          return;
        }
        setSubmitErrorKind("generic");
        return;
      }

      if (!data || typeof data !== "object") {
        setSubmitErrorKind("generic");
        return;
      }

      const typed = data as TriageResult;
      resultCacheRef.current[targetLang] = typed;
      setResultLang(targetLang);
      setResult(typed);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        if (timedOut) {
          setSubmitErrorKind("timeout");
        }
        return;
      }
      setSubmitErrorKind("network");
    } finally {
      clearTimeout(timeoutId);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsSubmitting(false);
      }
    }
  }

  async function handleTrySample(sampleId: DemoSampleId) {
    if (isSubmitting || isRecording || isCompressingPhoto) return;
    photoRequestIdRef.current++;
    const sample = DEMO_SAMPLES[sampleId];
    const sampleNote = lang === "bn" ? sample.noteBn : sample.noteEn;
    setSubmitErrorKind(null);
    setSelectedSubject(sample.subject);
    setNotes(sampleNote);
    deleteAudio();

    try {
      const res = await fetch(sample.path);
      if (!res.ok) throw new Error("Sample image unavailable");
      const blob = await res.blob();
      const file = new File([blob], sample.fileName, {
        type: blob.type || "image/jpeg",
      });
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      setPhotoFile(file);
      setPhotoPreviewUrl(URL.createObjectURL(file));
      resultCacheRef.current = {};
      void runTriage(lang, undefined, {
        imageFile: file,
        subject: sample.subject,
        text: sampleNote,
      });
    } catch {
      setSubmitErrorKind("network");
    }
  }

  function handleCancelSubmit() {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsSubmitting(false);
    setSubmitErrorKind(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    resultCacheRef.current = {};
    void runTriage(lang);
  }

  function handleNewCheck() {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    resultCacheRef.current = {};
    stopGuide();
    clearGuideError();
    window.scrollTo({ top: 0, behavior: "instant" });
    setIsSubmitting(false);
    setResult(null);
    setSelectedSubject(null);
    handleRemovePhoto();
    deleteAudio();
    clearMicError();
    setNotes("");
    setSubmitErrorKind(null);
  }

  return (
    <div className="flex min-h-full w-full flex-col">
      {/* Minimal Apple-Style Frosted Header */}
      <header
        className="sticky top-0 z-20 backdrop-blur-xl"
        style={{ backgroundColor: "var(--header-bg)" }}
      >
        <div className="mx-auto flex h-14 w-full max-w-lg items-center justify-between gap-2 px-4 md:max-w-3xl md:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandLogo />
            <div className="min-w-0">
              <h1
                className="truncate text-base font-bold leading-tight"
                style={{ color: "var(--text-primary)" }}
              >
                {strings.appName}
              </h1>
              <p
                className="truncate text-xs leading-tight"
                style={{ color: "var(--text-secondary)" }}
              >
                {strings.tagline}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Theme Toggle */}
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={strings.themeToggleLabel}
              title={strings.themeToggleLabel}
              className="flex h-11 w-11 items-center justify-center rounded-full transition-transform duration-150 active:scale-[0.94] cursor-pointer"
              style={{
                backgroundColor: "var(--bg-surface)",
                color: "var(--text-secondary)",
              }}
            >
              <span className="relative h-5 w-5">
                <svg
                  aria-hidden="true"
                  className={`absolute inset-0 h-5 w-5 transition-all duration-200 ${
                    theme === "dark"
                      ? "rotate-0 scale-100 opacity-100"
                      : "-rotate-90 scale-75 opacity-0"
                  }`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
                <svg
                  aria-hidden="true"
                  className={`absolute inset-0 h-5 w-5 transition-all duration-200 ${
                    theme === "light"
                      ? "rotate-0 scale-100 opacity-100"
                      : "rotate-90 scale-75 opacity-0"
                  }`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              </span>
            </button>

            {/* Sliding Language Segmented Pill */}
            <div
              role="group"
              aria-label="Language"
              className="relative grid h-11 grid-cols-2 rounded-full"
              style={{ backgroundColor: "var(--bg-surface)" }}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 [transition-timing-function:cubic-bezier(0.34,1.4,0.64,1)] ${
                  lang === "en" ? "translate-x-full" : "translate-x-0"
                }`}
                style={{ backgroundColor: "var(--accent-primary)" }}
              />
              <button
                type="button"
                onClick={() => handleLanguageChange("bn")}
                aria-pressed={lang === "bn"}
                className="relative z-10 min-h-[44px] min-w-[52px] rounded-full px-3 text-xs font-bold transition-colors duration-200 cursor-pointer"
                style={{
                  color:
                    lang === "bn"
                      ? "var(--accent-primary-text)"
                      : "var(--text-secondary)",
                }}
              >
                {strings.langLabelBn}
              </button>
              <button
                type="button"
                onClick={() => handleLanguageChange("en")}
                aria-pressed={lang === "en"}
                className="relative z-10 min-h-[44px] min-w-[52px] rounded-full px-3 text-xs font-bold transition-colors duration-200 cursor-pointer"
                style={{
                  color:
                    lang === "en"
                      ? "var(--accent-primary-text)"
                      : "var(--text-secondary)",
                }}
              >
                {strings.langLabelEn}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 py-4 md:max-w-3xl md:gap-6 md:px-6 md:py-6">
        {result ? (
          <TriageCard
            result={result}
            resultLang={resultLang}
            lang={lang}
            strings={strings}
            isRegenerating={isSubmitting}
            onRegenerateInCurrentLang={() => {
              const cached = resultCacheRef.current[lang];
              if (cached) {
                setResultLang(lang);
                setResult(cached);
              } else {
                void runTriage(lang, result);
              }
            }}
            onNewCheck={handleNewCheck}
          />
        ) : isSubmitting ? (
          <InteractiveTriageLoader
            lang={lang}
            strings={strings}
            loadingSeconds={loadingSeconds}
            loadingStageIndex={loadingStageIndex}
            hasPhoto={Boolean(photoFile)}
            photoPreviewUrl={photoPreviewUrl}
            onCancel={handleCancelSubmit}
            formatTimer={formatTimer}
            formatNumber={formatNumberForLang}
          />
        ) : (
          <form
            onSubmit={handleSubmit}
            className="flex min-w-0 flex-1 flex-col gap-4 md:grid md:grid-cols-12 md:items-start md:gap-6"
          >
            {/* Left Column (7/12 on desktop): Hero + Subject Chips + Capture Tiles */}
            <div className="flex min-w-0 flex-col gap-4 md:col-span-7 md:gap-6">
              {/* Editorial Hero Greeting + Natural Gemini Audio Guide */}
              <section className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <h2
                    ref={formHeadingRef}
                    tabIndex={-1}
                    className="scroll-mt-20 text-[28px] font-bold leading-tight tracking-tight focus:outline-none"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {strings.heroTitle}
                  </h2>

                  <button
                    type="button"
                    onClick={() => void toggleGuide(strings.audioGuideText, lang)}
                    aria-pressed={guideStatus === "playing"}
                    className="inline-flex min-h-[44px] min-w-[100px] shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-transform duration-150 active:scale-[0.96] cursor-pointer"
                    style={{
                      backgroundColor:
                        guideStatus === "playing"
                          ? "var(--accent-primary)"
                          : "var(--bg-surface)",
                      color:
                        guideStatus === "playing"
                          ? "var(--accent-primary-text)"
                          : "var(--text-primary)",
                    }}
                  >
                    {guideStatus === "loading" ? (
                      <svg
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 animate-spin"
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
                    ) : guideStatus === "playing" ? (
                      <VoiceOrb
                        active
                        variant="speaking"
                        audioLevelRef={guideAudioLevelRef}
                        size="sm"
                        className="-my-2 -ml-1.5"
                      />
                    ) : (
                      <svg
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      </svg>
                    )}
                    <span>
                      {guideStatus === "loading"
                        ? strings.audioGuideLoadingBtn
                        : guideStatus === "playing"
                          ? strings.audioGuideStopBtn
                          : strings.audioGuideBtn}
                    </span>
                  </button>
                </div>

                <p
                  className="text-sm leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {strings.heroSubtitle}
                </p>

                {guideError && (
                  <div
                    role="status"
                    className="flex items-center justify-between gap-2 rounded-2xl px-4 py-2 text-xs font-medium"
                    style={{
                      backgroundColor: "var(--severity-mod-bg)",
                      color: "var(--severity-mod-text)",
                    }}
                  >
                    <span>{guideError}</span>
                    <button
                      type="button"
                      onClick={clearGuideError}
                      aria-label={strings.dismissWarningLabel}
                      className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base font-bold cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                )}
              </section>

              {/* Wrapped Subject Pill Strip (All 5 visible with zero clipping) */}
              <fieldset className="m-0 min-w-0 w-full border-0 p-0">
                <legend className="sr-only">{strings.quickSubjectLabel}</legend>
                <div className="flex w-full flex-wrap gap-2 py-1">
                  {SUBJECT_IDS.map((id) => {
                    const isSelected = selectedSubject === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() =>
                          setSelectedSubject((prev) => (prev === id ? null : id))
                        }
                        aria-pressed={isSelected}
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all duration-150 active:scale-[0.96] cursor-pointer"
                        style={{
                          backgroundColor: isSelected
                            ? "var(--accent-primary)"
                            : "var(--bg-surface)",
                          color: isSelected
                            ? "var(--accent-primary-text)"
                            : "var(--text-primary)",
                        }}
                      >
                        <SubjectIcon id={id} />
                        <span>{strings.subjects[id].label}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* 3 Try-Sample Quick-Demo Buttons */}
              <div className="flex flex-col gap-2">
                <span
                  className="eyebrow-label"
                  style={{ color: "var(--text-muted)" }}
                >
                  ⚡ {strings.sampleDemoLabel}
                </span>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: "rice_blast", label: strings.sampleRiceBlast },
                      { id: "potato_blight", label: strings.samplePotatoBlight },
                      { id: "cattle_lsd", label: strings.sampleCattleLsd },
                    ] as const
                  ).map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => void handleTrySample(sample.id)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-transform duration-150 active:scale-[0.96] cursor-pointer"
                      style={{
                        backgroundColor: "var(--accent-primary-soft)",
                        borderColor: "var(--accent-primary-border)",
                        color: "var(--accent-primary)",
                      }}
                    >
                      <span aria-hidden="true">▶</span>
                      <span>{sample.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Hidden File Inputs */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoSelected}
                className="sr-only"
                aria-label={strings.takePhotoBtn}
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoSelected}
                className="sr-only"
                aria-label={strings.galleryBtn}
              />

              {/* Two Symmetrical Side-by-Side Hero Capture Tiles (zero orphaned 50% voids) */}
              <section className="grid grid-cols-2 gap-4">
                {/* Photo Tile */}
                {photoPreviewUrl ? (
                  <div className="apple-card animate-photo-enter relative col-span-2 h-44 overflow-hidden rounded-[22px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoPreviewUrl}
                      alt="Selected symptom preview"
                      className="h-full w-full object-cover"
                    />
                    <span
                      className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold backdrop-blur-md"
                      style={{
                        backgroundColor: "var(--badge-overlay-bg)",
                        color: "var(--badge-overlay-text)",
                      }}
                    >
                      ✓ {strings.photoReadyBadge}
                    </span>
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-2 bg-gradient-to-t from-black/75 via-black/35 to-transparent p-3">
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-full px-4 py-2 text-xs font-bold backdrop-blur-md transition-transform duration-150 active:scale-[0.96] cursor-pointer"
                        style={{
                          backgroundColor: "var(--badge-overlay-bg)",
                          color: "var(--badge-overlay-text)",
                        }}
                      >
                        {strings.replacePhotoBtn}
                      </button>
                      <button
                        type="button"
                        onClick={handleRemovePhoto}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-full px-4 py-2 text-xs font-bold backdrop-blur-md transition-transform duration-150 active:scale-[0.96] cursor-pointer"
                        style={{
                          backgroundColor: "var(--status-urgent-solid)",
                          color: "var(--status-urgent-solid-text)",
                        }}
                      >
                        {strings.removePhotoBtn}
                      </button>
                    </div>
                  </div>
                ) : audioPreviewUrl ? (
                  /* Expanded horizontal Photo card when voice note is attached (prevents orphaned 50% void) */
                  <div className="apple-card col-span-2 flex min-h-[104px] flex-row items-center justify-between gap-3 rounded-[22px] px-5 py-4">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={isCompressingPhoto}
                      className="flex min-h-[56px] flex-1 items-center gap-3 rounded-2xl text-left transition-transform duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-50"
                    >
                      <span
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
                        style={{
                          backgroundColor: "var(--accent-primary-soft)",
                          color: "var(--accent-primary)",
                        }}
                      >
                        <svg
                          aria-hidden="true"
                          className="h-6 w-6"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                          <circle cx="12" cy="13" r="3" />
                        </svg>
                      </span>
                      <span
                        className="text-base font-bold leading-tight"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {isCompressingPhoto
                          ? strings.photoCompressing
                          : strings.photoTitle}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      disabled={isCompressingPhoto}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-transform duration-150 active:scale-[0.96] cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: "var(--bg-inset)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                        <circle cx="9" cy="9" r="2" />
                        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                      </svg>
                      <span>{strings.galleryBtn}</span>
                    </button>
                  </div>
                ) : (
                  /* Symmetrical Idle Photo Card */
                  <div className="apple-card flex min-h-[168px] flex-col items-center justify-between rounded-[22px] p-4 text-center">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={isCompressingPhoto}
                      className="flex w-full flex-1 flex-col items-center justify-center gap-3 rounded-2xl transition-transform duration-150 active:scale-[0.97] cursor-pointer disabled:opacity-50"
                    >
                      <span
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
                        style={{
                          backgroundColor: "var(--accent-primary-soft)",
                          color: "var(--accent-primary)",
                        }}
                      >
                        <svg
                          aria-hidden="true"
                          className="h-6 w-6"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                          <circle cx="12" cy="13" r="3" />
                        </svg>
                      </span>
                      <span
                        className="text-base font-bold leading-tight"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {isCompressingPhoto
                          ? strings.photoCompressing
                          : strings.photoTitle}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      disabled={isCompressingPhoto}
                      className="mt-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-transform duration-150 active:scale-[0.96] cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: "var(--bg-inset)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                        <circle cx="9" cy="9" r="2" />
                        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                      </svg>
                      <span>{strings.galleryBtn}</span>
                    </button>
                  </div>
                )}

                {/* Voice Tile */}
                {audioPreviewUrl ? (
                  <div className="col-span-2">
                    <VoicePreviewPlayer
                      key={audioPreviewUrl}
                      src={audioPreviewUrl}
                      recordedDuration={recordingSeconds}
                      lang={lang}
                      strings={strings}
                      onRerecord={toggleRecording}
                      onDelete={handleDeleteAudio}
                    />
                  </div>
                ) : photoPreviewUrl ? (
                  /* Expanded horizontal Voice card when photo is attached */
                  <button
                    type="button"
                    onClick={toggleRecording}
                    aria-pressed={isRecording}
                    className="apple-card col-span-2 flex min-h-[104px] flex-row items-center justify-between gap-3 rounded-[22px] px-5 py-4 text-left transition-all duration-150 active:scale-[0.97] cursor-pointer"
                    style={{
                      backgroundColor: isRecording
                        ? "var(--status-urgent-solid)"
                        : undefined,
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${
                          isRecording ? "mic-ring-gpu" : ""
                        }`}
                        style={{
                          backgroundColor: isRecording
                            ? "var(--badge-overlay-bg)"
                            : "var(--accent-voice-soft)",
                          color: isRecording ? "#ffffff" : "var(--accent-voice)",
                        }}
                      >
                        <svg
                          aria-hidden="true"
                          className="h-6 w-6"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          {isRecording ? (
                            <rect x="6" y="6" width="12" height="12" rx="2" />
                          ) : (
                            <>
                              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                              <line x1="12" x2="12" y1="19" y2="22" />
                            </>
                          )}
                        </svg>
                      </span>

                      <div className="flex flex-col items-start text-left">
                        <span
                          className="text-base font-bold leading-tight"
                          style={{
                            color: isRecording ? "#ffffff" : "var(--text-primary)",
                          }}
                        >
                          {isRecording
                            ? `${strings.stopRecordingBtn} (${formatTimer(recordingSeconds, lang)})`
                            : strings.voiceTitle}
                        </span>
                        <span
                          className="mt-1 text-xs font-medium tabular-nums"
                          style={{
                            color: isRecording
                              ? "rgba(255,255,255,0.85)"
                              : "var(--text-muted)",
                          }}
                        >
                          {strings.voiceHint}
                        </span>
                      </div>
                    </div>

                    {isRecording ? (
                      <VoiceOrb
                        active
                        variant="listening"
                        audioLevelRef={micAudioLevelRef}
                        size="md"
                      />
                    ) : (
                      <span
                        className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full px-4 py-2 text-xs font-semibold tabular-nums"
                        style={{
                          backgroundColor: "var(--bg-inset)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {strings.recordingLimitHint}
                      </span>
                    )}
                  </button>
                ) : (
                  /* Symmetrical Idle Voice Card */
                  <button
                    type="button"
                    onClick={toggleRecording}
                    aria-pressed={isRecording}
                    className="apple-card flex min-h-[168px] flex-col items-center justify-between rounded-[22px] p-4 text-center transition-all duration-150 active:scale-[0.97] cursor-pointer"
                    style={{
                      backgroundColor: isRecording
                        ? "var(--status-urgent-solid)"
                        : undefined,
                    }}
                  >
                    <div className="flex w-full flex-1 flex-col items-center justify-center gap-3">
                      {isRecording ? (
                        <VoiceOrb
                          active
                          variant="listening"
                          audioLevelRef={micAudioLevelRef}
                          size="md"
                        />
                      ) : (
                        <span
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
                          style={{
                            backgroundColor: "var(--accent-voice-soft)",
                            color: "var(--accent-voice)",
                          }}
                        >
                          <svg
                            aria-hidden="true"
                            className="h-6 w-6"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.1"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                            <line x1="12" x2="12" y1="19" y2="22" />
                          </svg>
                        </span>
                      )}

                      <span
                        className="text-base font-bold leading-tight"
                        style={{
                          color: isRecording ? "#ffffff" : "var(--text-primary)",
                        }}
                      >
                        {isRecording ? strings.stopRecordingBtn : strings.voiceTitle}
                      </span>
                    </div>

                    <span
                      className="mt-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold tabular-nums"
                      style={{
                        backgroundColor: isRecording
                          ? "var(--badge-overlay-bg)"
                          : "var(--bg-inset)",
                        color: isRecording ? "#ffffff" : "var(--text-secondary)",
                      }}
                    >
                      {isRecording ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="flex h-3.5 items-center gap-[2px]"
                          >
                            {[0, 120, 220].map((delay, i) => (
                              <span
                                key={i}
                                className="voice-wave-bar-active h-3 w-[2.5px] rounded-full bg-white"
                                style={{ animationDelay: `${delay}ms` }}
                              />
                            ))}
                          </span>
                          <span>{formatTimer(recordingSeconds, lang)}</span>
                        </>
                      ) : (
                        strings.recordingLimitHint
                      )}
                    </span>
                  </button>
                )}
              </section>

              {hasPhotoError && (
                <p
                  role="alert"
                  className="rounded-2xl px-4 py-3 text-xs font-medium"
                  style={{
                    backgroundColor: "var(--severity-mod-bg)",
                    color: "var(--severity-mod-text)",
                  }}
                >
                  {strings.photoError}
                </p>
              )}

              {micError && (
                <p
                  role="alert"
                  className="rounded-2xl px-4 py-3 text-xs font-medium"
                  style={{
                    backgroundColor: "var(--severity-mod-bg)",
                    color: "var(--severity-mod-text)",
                  }}
                >
                  {micError}
                </p>
              )}
            </div>

            {/* Right Column (5/12 on desktop): Notes + Primary CTA / Error State + 16123 */}
            <div className="flex min-w-0 flex-1 flex-col gap-4 md:col-span-5 md:flex-none md:sticky md:top-20">
              {/* Clean Inline Notes Field (Zero Extra Clicks) */}
              <section className="apple-card relative rounded-[20px] p-1 focus-within:ring-2 focus-within:ring-[var(--accent-primary)]">
                <label htmlFor="krishiaid-notes" className="sr-only">
                  {strings.notesLabel}
                </label>
                <textarea
                  id="krishiaid-notes"
                  rows={2}
                  maxLength={MAX_NOTES_LENGTH}
                  spellCheck={false}
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    if (submitErrorKind) setSubmitErrorKind(null);
                  }}
                  placeholder={strings.notesPlaceholder}
                  className="w-full resize-none rounded-[16px] bg-transparent px-4 pt-3 pb-8 text-base leading-relaxed focus:outline-none md:min-h-[152px]"
                  style={{ color: "var(--text-primary)" }}
                />
                {notes.length > 0 && (
                  <span
                    className="pointer-events-none absolute right-4 bottom-2 text-[11px] font-medium tabular-nums"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {formatNumberForLang(notes.length, lang)}/
                    {formatNumberForLang(MAX_NOTES_LENGTH, lang)}
                  </span>
                )}
              </section>

              {/* Error Banner (replaces bottom CTA + 16123 block to avoid stacked duplicate actions) */}
              {submitErrorKind ? (
                <div
                  role="alert"
                  className="animate-card-enter flex flex-col gap-3 rounded-[20px] p-4"
                  style={{ backgroundColor: "var(--severity-urgent-bg)" }}
                >
                  <div>
                    <p
                      className="text-sm font-bold"
                      style={{ color: "var(--severity-urgent-text)" }}
                    >
                      {strings.errorTitle}
                    </p>
                    <p
                      className="mt-1 text-sm"
                      style={{ color: "var(--severity-urgent-text)" }}
                    >
                      {resolveSubmitErrorMessage(submitErrorKind, strings)}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row md:flex-col">
                    <button
                      type="submit"
                      className="min-h-[48px] w-full flex-1 rounded-xl px-4 py-2 text-sm font-bold transition-transform duration-150 active:scale-[0.98] cursor-pointer"
                      style={{
                        backgroundColor: "var(--status-urgent-solid)",
                        color: "var(--status-urgent-solid-text)",
                      }}
                    >
                      {strings.tryAgainBtn}
                    </button>
                    <a
                      href="tel:16123"
                      className="flex min-h-[48px] w-full items-center justify-center rounded-xl px-4 py-2 text-sm font-bold transition-transform duration-150 active:scale-[0.98] sm:w-auto md:w-full"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        color: "var(--severity-urgent-text)",
                      }}
                    >
                      {strings.call16123Btn}
                    </a>
                  </div>
                </div>
              ) : (
                /* Apple Primary CTA + Quiet Emergency Line */
                <div className="mt-auto flex flex-col gap-2 pt-2 md:mt-0 md:pt-0">
                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="apple-cta flex min-h-[56px] w-full items-center justify-center rounded-2xl px-6 py-4 text-base font-bold transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed"
                  >
                    {strings.analyzeBtn}
                  </button>

                  <p
                    className="flex flex-wrap items-center justify-center gap-x-1 text-center text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <span>{strings.helplinePromptPrefix}</span>
                    <a
                      href="tel:16123"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl px-2 font-bold underline underline-offset-2"
                      style={{ color: "var(--accent-primary)" }}
                    >
                      {strings.helplineLinkLabel}
                    </a>
                  </p>
                </div>
              )}
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
