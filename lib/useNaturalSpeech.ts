"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Language } from "@/lib/triage-types";

export type SpeechStatus = "idle" | "loading" | "playing";

interface UseNaturalSpeechReturn {
  status: SpeechStatus;
  error: string | null;
  audioLevelRef: React.MutableRefObject<number>;
  preload: (text: string, lang: Language) => Promise<void>;
  toggle: (text: string, lang: Language) => Promise<void>;
  stop: () => void;
  clearError: () => void;
}

const MAX_SESSION_AUDIO_CACHE = 24;

function scoreVoiceQuality(voice: SpeechSynthesisVoice, lang: Language): number {
  const vLang = voice.lang.toLowerCase();
  const vName = voice.name.toLowerCase();
  const prefix = lang === "bn" ? "bn" : "en";
  if (!vLang.startsWith(prefix)) return -1;

  let score = 0;
  if (lang === "bn" && vLang === "bn-bd") score += 40;
  else if (lang === "en" && (vLang === "en-us" || vLang === "en-gb")) score += 30;
  else score += 10;

  if (vName.includes("natural") || vName.includes("online") || vName.includes("neural")) {
    score += 100;
  }
  if (vName.includes("google")) score += 80;
  if (
    vName.includes("nabanita") ||
    vName.includes("pradeep") ||
    vName.includes("tanishaa") ||
    vName.includes("aria") ||
    vName.includes("jenny") ||
    vName.includes("sonia") ||
    vName.includes("samantha")
  ) {
    score += 60;
  }
  if (vName.includes("david") || vName.includes("zira") || vName.includes("mark")) {
    score -= 20;
  }
  if (!voice.localService) score += 25;
  return score;
}

function pickBestVoice(lang: Language): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  let best: SpeechSynthesisVoice | undefined;
  let bestScore = -1;
  for (const v of voices) {
    const s = scoreVoiceQuality(v, lang);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best;
}

const TTS_REQUEST_TIMEOUT_MS = 35000;
const TRANSIENT_RETRY_DELAY_MS = 350;

type PreloadOutcome =
  | { url: string; status: 200 }
  | { url: null; status?: number; aborted?: boolean };

function isTransientTtsStatus(status: number | undefined): boolean {
  return status === 502 || status === 503;
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchTtsAudioBlob(
  text: string,
  lang: Language,
  parentSignal: AbortSignal
): Promise<
  | { ok: true; blob: Blob }
  | { ok: false; status?: number; aborted: boolean; error: Error }
> {
  const attemptController = new AbortController();
  const onParentAbort = () =>
    attemptController.abort(new DOMException("Aborted", "AbortError"));
  if (parentSignal.aborted) {
    return {
      ok: false,
      aborted: true,
      error: new DOMException("Aborted", "AbortError"),
    };
  }
  parentSignal.addEventListener("abort", onParentAbort, { once: true });
  const timeoutId = setTimeout(
    () => attemptController.abort(new DOMException("Timed out", "AbortError")),
    TTS_REQUEST_TIMEOUT_MS
  );

  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, lang }),
      signal: attemptController.signal,
    });

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        aborted: false,
        error: new Error(`TTS HTTP ${res.status}`),
      };
    }

    const provider = res.headers.get("X-TTS-Provider");
    if (provider) {
      console.info(`[KrishiAid TTS] Provider: ${provider}`);
    }

    const blob = await res.blob();
    if (blob.size === 0) {
      return {
        ok: false,
        aborted: false,
        error: new Error("Empty audio blob"),
      };
    }

    return { ok: true, blob };
  } catch (err) {
    const aborted =
      attemptController.signal.aborted ||
      (err instanceof DOMException && err.name === "AbortError");
    return {
      ok: false,
      aborted,
      error: err instanceof Error ? err : new Error("TTS request failed"),
    };
  } finally {
    clearTimeout(timeoutId);
    parentSignal.removeEventListener("abort", onParentAbort);
  }
}

export function useNaturalSpeech(
  fallbackErrorMessage: string,
  quotaErrorMessage?: string
): UseNaturalSpeechReturn {
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const statusRef = useRef<SpeechStatus>("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const preloadAbortRef = useRef<{ key: string; controller: AbortController } | null>(null);
  const preloadPromiseRef = useRef<{
    key: string;
    promise: Promise<PreloadOutcome>;
  } | null>(null);
  const cacheMapRef = useRef<Map<string, string>>(new Map());
  const playSessionRef = useRef(0);
  const isMountedRef = useRef(true);
  const audioLevelRef = useRef(0);
  const levelRafRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const synthActiveRef = useRef(false);

  const stopMeter = useCallback(() => {
    if (levelRafRef.current) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = 0;
    }
    audioLevelRef.current = 0;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const setCachedUrl = useCallback((key: string, url: string) => {
    const map = cacheMapRef.current;
    const existing = map.get(key);
    if (existing && existing !== url) {
      URL.revokeObjectURL(existing);
      map.delete(key);
    }
    map.set(key, url);
    if (map.size > MAX_SESSION_AUDIO_CACHE) {
      const oldestKey = map.keys().next().value;
      if (oldestKey) {
        const oldestUrl = map.get(oldestKey);
        if (oldestUrl) URL.revokeObjectURL(oldestUrl);
        map.delete(oldestKey);
      }
    }
  }, []);

  const updateStatus = useCallback((next: SpeechStatus) => {
    statusRef.current = next;
    if (isMountedRef.current) {
      setStatus(next);
    }
  }, []);

  const stop = useCallback(() => {
    playSessionRef.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    stopMeter();
    if (synthActiveRef.current && typeof window !== "undefined" && "speechSynthesis" in window) {
      synthActiveRef.current = false;
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    updateStatus("idle");
  }, [stopMeter, updateStatus]);

  useEffect(() => {
    isMountedRef.current = true;
    const cacheMap = cacheMapRef.current;
    return () => {
      isMountedRef.current = false;
      abortRef.current?.abort();
      abortRef.current = null;
      preloadAbortRef.current?.controller.abort();
      preloadAbortRef.current = null;
      preloadPromiseRef.current = null;
      stopMeter();
      if (synthActiveRef.current && typeof window !== "undefined" && "speechSynthesis" in window) {
        synthActiveRef.current = false;
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      for (const url of cacheMap.values()) {
        URL.revokeObjectURL(url);
      }
      cacheMap.clear();
    };
  }, [stopMeter]);

  const speakWithBrowserFallback = useCallback(
    (text: string, lang: Language, sessionId: number): boolean => {
      if (
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        typeof SpeechSynthesisUtterance === "undefined"
      ) {
        return false;
      }
      if (!isMountedRef.current || sessionId !== playSessionRef.current) {
        return false;
      }

      try {
        window.speechSynthesis.cancel();
        const chunks = text
          .split(/(?<=[.!?।\n])\s+/)
          .map((c) => c.trim())
          .filter(Boolean);
        const queue = chunks.length > 0 ? chunks : [text];

        const targetLang = lang === "bn" ? "bn-BD" : "en-US";
        const allVoices = window.speechSynthesis.getVoices();
        const preferredVoice = pickBestVoice(lang);
        if (lang === "bn" && allVoices.length > 0 && !preferredVoice) {
          return false;
        }

        let boundaryBoost = 0;
        let tick = 0;
        const driveEnvelope = () => {
          if (
            !synthActiveRef.current ||
            !isMountedRef.current ||
            sessionId !== playSessionRef.current
          ) {
            return;
          }
          tick += 0.14;
          boundaryBoost *= 0.88;
          const base = 0.28 + 0.24 * Math.sin(tick) + 0.14 * Math.cos(tick * 2.3);
          audioLevelRef.current = Math.min(1, Math.max(0.12, base + boundaryBoost));
          levelRafRef.current = requestAnimationFrame(driveEnvelope);
        };

        const finish = () => {
          synthActiveRef.current = false;
          stopMeter();
          try {
            window.speechSynthesis.cancel();
          } catch {
            // Ignore
          }
          if (isMountedRef.current && sessionId === playSessionRef.current) {
            updateStatus("idle");
          }
        };

        synthActiveRef.current = true;
        updateStatus("playing");
        levelRafRef.current = requestAnimationFrame(driveEnvelope);

        queue.forEach((chunk, index) => {
          const utterance = new SpeechSynthesisUtterance(chunk);
          utterance.lang = targetLang;
          utterance.rate = lang === "bn" ? 0.96 : 0.98;
          utterance.pitch = 1.0;
          if (preferredVoice) {
            utterance.voice = preferredVoice;
          }
          utterance.onboundary = () => {
            boundaryBoost = 0.42;
          };
          if (index === queue.length - 1) {
            utterance.onend = finish;
            utterance.onerror = finish;
          }
          window.speechSynthesis.speak(utterance);
        });
        return true;
      } catch {
        synthActiveRef.current = false;
        stopMeter();
        return false;
      }
    },
    [stopMeter, updateStatus]
  );

  const playUrl = useCallback(
    async (url: string, sessionId: number): Promise<boolean> => {
      if (!isMountedRef.current || sessionId !== playSessionRef.current) {
        return false;
      }

      const audio = new Audio(url);
      audioRef.current = audio;

      audio.onended = () => {
        if (audioRef.current === audio) {
          audioRef.current = null;
          stopMeter();
          updateStatus("idle");
        }
      };
      audio.onerror = () => {
        if (audioRef.current === audio) {
          audioRef.current = null;
          stopMeter();
          updateStatus("idle");
        }
      };

      try {
        await audio.play();
        if (
          !isMountedRef.current ||
          sessionId !== playSessionRef.current ||
          audioRef.current !== audio
        ) {
          audio.pause();
          audio.currentTime = 0;
          if (audioRef.current === audio) {
            audioRef.current = null;
          }
          stopMeter();
          return false;
        }

        // Real-time playback level meter for the Voice Orb
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            if (ctx.state === "suspended") {
              void ctx.resume().catch(() => {});
            }
            audioCtxRef.current = ctx;
            const source = ctx.createMediaElementSource(audio);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            analyser.connect(ctx.destination);
            const data = new Uint8Array(analyser.frequencyBinCount);
            const sample = () => {
              if (!audioCtxRef.current || audioRef.current !== audio) return;
              analyser.getByteTimeDomainData(data);
              let sum = 0;
              for (let i = 0; i < data.length; i++) {
                const norm = (data[i] - 128) / 128;
                sum += norm * norm;
              }
              const rms = Math.sqrt(sum / data.length);
              audioLevelRef.current = Math.min(1, rms * 4.2);
              levelRafRef.current = requestAnimationFrame(sample);
            };
            levelRafRef.current = requestAnimationFrame(sample);
          }
        } catch {
          // Fallback: orb pulses smoothly even if Web Audio metering is unavailable
        }

        updateStatus("playing");
        return true;
      } catch {
        if (audioRef.current === audio) {
          audioRef.current = null;
          stopMeter();
          updateStatus("idle");
        }
        return false;
      }
    },
    [stopMeter, updateStatus]
  );

  const preload = useCallback(async (text: string, lang: Language) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const cacheKey = `${lang}:${trimmed}`;
    const existingCached = cacheMapRef.current.get(cacheKey);
    if (existingCached) return;
    if (preloadPromiseRef.current?.key === cacheKey) {
      await preloadPromiseRef.current.promise;
      return;
    }

    preloadAbortRef.current?.controller.abort();
    const controller = new AbortController();
    preloadAbortRef.current = { key: cacheKey, controller };

    const promise = (async (): Promise<PreloadOutcome> => {
      try {
        const result = await fetchTtsAudioBlob(trimmed, lang, controller.signal);
        if (!result.ok) {
          return {
            url: null,
            status: result.status,
            aborted: result.aborted,
          };
        }

        if (!isMountedRef.current || controller.signal.aborted) {
          return { url: null, aborted: true };
        }

        const existing = cacheMapRef.current.get(cacheKey);
        if (existing) {
          return { url: existing, status: 200 };
        }
        const url = URL.createObjectURL(result.blob);
        setCachedUrl(cacheKey, url);
        return { url, status: 200 };
      } catch {
        return { url: null };
      } finally {
        if (preloadAbortRef.current?.controller === controller) {
          preloadAbortRef.current = null;
        }
        if (preloadPromiseRef.current?.key === cacheKey) {
          preloadPromiseRef.current = null;
        }
      }
    })();

    preloadPromiseRef.current = { key: cacheKey, promise };
    await promise;
  }, [setCachedUrl]);

  const toggle = useCallback(
    async (text: string, lang: Language) => {
      setError(null);

      if (statusRef.current !== "idle") {
        stop();
        return;
      }

      const trimmed = text.trim();
      if (!trimmed) return;

      const cacheKey = `${lang}:${trimmed}`;
      const sessionId = ++playSessionRef.current;
      updateStatus("loading");

      const cachedUrl = cacheMapRef.current.get(cacheKey);
      if (cachedUrl) {
        const played = await playUrl(cachedUrl, sessionId);
        if (played || !isMountedRef.current || sessionId !== playSessionRef.current) {
          return;
        }
        // Fall through to re-fetch if cached playback failed
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        let preloadFailedWithTransientStatus = false;
        const inflightPreload = preloadPromiseRef.current;
        if (inflightPreload?.key === cacheKey) {
          const preloadOutcome = await inflightPreload.promise;
          if (!isMountedRef.current || sessionId !== playSessionRef.current) {
            return;
          }

          if (preloadOutcome.url) {
            const played = await playUrl(preloadOutcome.url, sessionId);
            if (played) return;
            if (!isMountedRef.current || sessionId !== playSessionRef.current) {
              return;
            }
            throw new Error("Audio playback failed");
          }

          if (isTransientTtsStatus(preloadOutcome.status)) {
            preloadFailedWithTransientStatus = true;
          } else {
            throw new Error("Preload failed");
          }
        }

        if (preloadFailedWithTransientStatus) {
          const shouldContinue = await sleepWithAbort(
            TRANSIENT_RETRY_DELAY_MS,
            controller.signal
          );
          if (!shouldContinue) {
            if (isMountedRef.current && sessionId === playSessionRef.current) {
              updateStatus("idle");
            }
            return;
          }
        }

        let result = await fetchTtsAudioBlob(trimmed, lang, controller.signal);

        // Perform 1 automatic retry on transient 502/503 when not already retried after preload
        if (
          !result.ok &&
          !result.aborted &&
          !preloadFailedWithTransientStatus &&
          isTransientTtsStatus(result.status)
        ) {
          const shouldRetry = await sleepWithAbort(
            TRANSIENT_RETRY_DELAY_MS,
            controller.signal
          );
          if (!shouldRetry) {
            if (isMountedRef.current && sessionId === playSessionRef.current) {
              updateStatus("idle");
            }
            return;
          }
          result = await fetchTtsAudioBlob(trimmed, lang, controller.signal);
        }

        if (!result.ok) {
          if (result.aborted || sessionId !== playSessionRef.current) {
            if (isMountedRef.current && sessionId === playSessionRef.current) {
              updateStatus("idle");
            }
            return;
          }
          if (result.status === 429) {
            const quotaErr = new Error("TTS quota exceeded");
            (quotaErr as Error & { isQuota?: boolean }).isQuota = true;
            throw quotaErr;
          }
          throw result.error;
        }

        if (
          !isMountedRef.current ||
          controller.signal.aborted ||
          sessionId !== playSessionRef.current
        ) {
          if (isMountedRef.current && sessionId === playSessionRef.current) {
            updateStatus("idle");
          }
          return;
        }

        const url = URL.createObjectURL(result.blob);
        setCachedUrl(cacheKey, url);

        const played = await playUrl(url, sessionId);
        if (!played) {
          if (!isMountedRef.current || sessionId !== playSessionRef.current) {
            return;
          }
          throw new Error("Audio playback failed");
        }
      } catch (err) {
        if (
          (err instanceof DOMException && err.name === "AbortError") ||
          sessionId !== playSessionRef.current
        ) {
          if (isMountedRef.current && sessionId === playSessionRef.current) {
            updateStatus("idle");
          }
          return;
        }

        // Seamless unlimited fallback to browser SpeechSynthesis when API quota (429) or network fails
        if (speakWithBrowserFallback(trimmed, lang, sessionId)) {
          return;
        }

        if (isMountedRef.current && sessionId === playSessionRef.current) {
          updateStatus("idle");
          const isQuota = Boolean(
            err && typeof err === "object" && (err as { isQuota?: boolean }).isQuota
          );
          setError(
            isQuota && quotaErrorMessage ? quotaErrorMessage : fallbackErrorMessage
          );
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [
      fallbackErrorMessage,
      playUrl,
      quotaErrorMessage,
      setCachedUrl,
      speakWithBrowserFallback,
      stop,
      updateStatus,
    ]
  );

  const clearError = useCallback(() => setError(null), []);

  return { status, error, audioLevelRef, preload, toggle, stop, clearError };
}
