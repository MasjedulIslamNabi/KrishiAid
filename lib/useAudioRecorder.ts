"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface AudioRecorderMessages {
  unsupported: string;
  denied: string;
  emptyRecording: string;
  recordError: string;
}

interface UseAudioRecorderOptions {
  maxDurationSeconds?: number;
  messages: AudioRecorderMessages;
  onRecordingStart?: () => void;
}

function getPreferredAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) {
    return undefined;
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

export function useAudioRecorder({
  maxDurationSeconds = 60,
  messages,
  onRecordingStart,
}: UseAudioRecorderOptions) {
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStartMsRef = useRef<number>(0);
  const audioLevelRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const levelRafRef = useRef<number>(0);
  const isStartingRef = useRef(false);

  const messagesRef = useRef(messages);
  const onRecordingStartRef = useRef(onRecordingStart);

  useEffect(() => {
    messagesRef.current = messages;
    onRecordingStartRef.current = onRecordingStart;
  }, [messages, onRecordingStart]);

  const clearTimer = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const stopMediaTracks = useCallback(() => {
    if (levelRafRef.current) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = 0;
    }
    audioLevelRef.current = 0;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(() => {
    clearTimer();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      stopMediaTracks();
      if (isMountedRef.current) {
        setIsRecording(false);
      }
    }
  }, [clearTimer, stopMediaTracks]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearTimer();
      const recorder = mediaRecorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.ondataavailable = null;
        recorder.onerror = null;
        if (recorder.state !== "inactive") {
          try {
            recorder.stop();
          } catch {
            // Ignore errors stopping an already-closing recorder on unmount
          }
        }
        mediaRecorderRef.current = null;
      }
      stopMediaTracks();
    };
  }, [clearTimer, stopMediaTracks]);

  useEffect(() => {
    return () => {
      if (audioPreviewUrl) {
        URL.revokeObjectURL(audioPreviewUrl);
      }
    };
  }, [audioPreviewUrl]);

  const toggleRecording = useCallback(async () => {
    setMicError(null);
    onRecordingStartRef.current?.();

    if (isRecording) {
      stopRecording();
      return;
    }
    if (isStartingRef.current) {
      return;
    }

    if (typeof window !== "undefined" && window.isSecureContext === false) {
      setMicError(
        "Microphone requires HTTPS or localhost. Open http://localhost:3000 instead of a LAN IP."
      );
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicError(messagesRef.current.unsupported);
      return;
    }

    isStartingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!isMountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      mediaStreamRef.current = stream;

      // Real-time microphone amplitude meter for the Voice Orb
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
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const sampleLevel = () => {
            if (!audioCtxRef.current) return;
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              const norm = (data[i] - 128) / 128;
              sum += norm * norm;
            }
            const rms = Math.sqrt(sum / data.length);
            audioLevelRef.current = Math.min(1, rms * 3.8);
            levelRafRef.current = requestAnimationFrame(sampleLevel);
          };
          levelRafRef.current = requestAnimationFrame(sampleLevel);
        }
      } catch {
        // Fallback: Voice Orb animates smoothly without Web Audio metering
      }

      const mimeType = getPreferredAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        clearTimer();
        stopMediaTracks();
        mediaRecorderRef.current = null;
        audioChunksRef.current = [];
        if (!isMountedRef.current) return;
        setIsRecording(false);
        setMicError(messagesRef.current.recordError);
      };

      recorder.onstop = () => {
        clearTimer();
        stopMediaTracks();
        mediaRecorderRef.current = null;
        if (!isMountedRef.current) return;

        const finalType = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: finalType });
        audioChunksRef.current = [];
        setIsRecording(false);

        if (blob.size === 0) {
          setRecordingSeconds(0);
          setMicError(messagesRef.current.emptyRecording);
          return;
        }

        const elapsedSeconds = Math.min(
          maxDurationSeconds,
          Math.max(1, Math.round((Date.now() - recordingStartMsRef.current) / 1000))
        );
        setRecordingSeconds(elapsedSeconds);

        const url = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioPreviewUrl(url);
      };

      setAudioBlob(null);
      setAudioPreviewUrl(null);
      setRecordingSeconds(0);
      setIsRecording(true);

      recordingStartMsRef.current = Date.now();
      recorder.start();

      timerIntervalRef.current = setInterval(() => {
        const elapsed = Math.floor(
          (Date.now() - recordingStartMsRef.current) / 1000
        );
        if (elapsed >= maxDurationSeconds) {
          setRecordingSeconds(maxDurationSeconds);
          stopRecording();
        } else {
          setRecordingSeconds(elapsed);
        }
      }, 250);
    } catch (err) {
      clearTimer();
      stopMediaTracks();
      if (isMountedRef.current) {
        setIsRecording(false);
        const errName =
          err && typeof err === "object" && "name" in err
            ? String((err as { name?: unknown }).name)
            : "";
        if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
          setMicError(
            "No microphone detected on this device. Connect a mic or type your symptoms below."
          );
        } else if (errName === "NotReadableError" || errName === "TrackStartError") {
          setMicError(
            "Microphone is in use by another app or tab. Close it and try again."
          );
        } else {
          setMicError(messagesRef.current.denied);
        }
      }
    } finally {
      isStartingRef.current = false;
    }
  }, [clearTimer, isRecording, maxDurationSeconds, stopMediaTracks, stopRecording]);

  const deleteAudio = useCallback(() => {
    setAudioBlob(null);
    setAudioPreviewUrl(null);
    setRecordingSeconds(0);
    setMicError(null);
  }, []);

  const clearMicError = useCallback(() => {
    setMicError(null);
  }, []);

  return {
    audioBlob,
    audioPreviewUrl,
    isRecording,
    recordingSeconds,
    micError,
    audioLevelRef,
    toggleRecording,
    stopRecording,
    deleteAudio,
    clearMicError,
  };
}
