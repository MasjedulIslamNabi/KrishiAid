import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  readJsonWithLimit,
} from "@/lib/security";
import type { Language } from "@/lib/triage-types";

const execFileAsync = promisify(execFile);

export const maxDuration = 60;

const MAX_TTS_CHARS = 900;
const MAX_TTS_CACHE_ENTRIES = 60;
const GEMINI_TTS_TIMEOUT_MS = 6000;
const NARRATE_TIMEOUT_MS = 3800;
const EDGE_TTS_TIMEOUT_MS = 20000;
const MAX_CONCURRENT_EDGE_TTS = 3;
const DISK_CACHE_DIR = path.join(os.tmpdir(), "krishiaid-hybrid-tts-cache-v2");
let activeEdgeTtsCount = 0;

type TtsProvider =
  | "gemini"
  | "elevenlabs-fallback"
  | "azure-fallback"
  | "edge-fallback";

interface CachedTtsAudio {
  buffer: Buffer;
  contentType: "audio/wav" | "audio/mpeg";
  provider: TtsProvider;
}

const EDGE_VOICES_BY_LANG: Record<Language, [string, string]> = {
  bn: ["bn-BD-NabanitaNeural", "bn-IN-TanishaaNeural"],
  en: ["en-US-AriaNeural", "en-US-AndrewNeural"],
};

const ttsCache = new Map<string, CachedTtsAudio>();

function diskCachePaths(key: string): { meta: string; audio: string } {
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 32);
  return {
    meta: path.join(DISK_CACHE_DIR, `${hash}.json`),
    audio: path.join(DISK_CACHE_DIR, `${hash}.bin`),
  };
}

function setTtsCache(key: string, entry: CachedTtsAudio, writeDisk = true) {
  if (ttsCache.has(key)) {
    ttsCache.delete(key);
  }
  ttsCache.set(key, entry);
  if (ttsCache.size > MAX_TTS_CACHE_ENTRIES) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) {
      ttsCache.delete(oldestKey);
    }
  }
  if (writeDisk) {
    try {
      fs.mkdirSync(DISK_CACHE_DIR, { recursive: true, mode: 0o700 });
      const paths = diskCachePaths(key);
      fs.writeFileSync(paths.audio, entry.buffer);
      fs.writeFileSync(
        paths.meta,
        JSON.stringify({
          contentType: entry.contentType,
          provider: entry.provider,
        }),
        "utf8"
      );
    } catch {
      // Ignore disk cache write errors
    }
  }
}

function readFromCache(key: string): CachedTtsAudio | null {
  const mem = ttsCache.get(key);
  if (mem) return mem;
  try {
    const paths = diskCachePaths(key);
    if (
      fs.existsSync(/*turbopackIgnore: true*/ paths.audio) &&
      fs.existsSync(/*turbopackIgnore: true*/ paths.meta)
    ) {
      const buffer = fs.readFileSync(/*turbopackIgnore: true*/ paths.audio);
      const meta = JSON.parse(
        fs.readFileSync(/*turbopackIgnore: true*/ paths.meta, "utf8")
      ) as {
        contentType?: "audio/wav" | "audio/mpeg";
        provider?: TtsProvider;
      };
      if (
        buffer.length > 100 &&
        (meta.contentType === "audio/wav" || meta.contentType === "audio/mpeg") &&
        (meta.provider === "gemini" ||
          meta.provider === "elevenlabs-fallback" ||
          meta.provider === "azure-fallback" ||
          meta.provider === "edge-fallback")
      ) {
        const entry: CachedTtsAudio = {
          buffer,
          contentType: meta.contentType,
          provider: meta.provider,
        };
        setTtsCache(key, entry, false);
        return entry;
      }
    }
  } catch {
    // Ignore disk cache read errors
  }
  return null;
}

function sanitizeSpeechText(raw: string, maxChars: number): string {
  const cleaned = raw
    .replace(/[*_`#>~]/g, " ")
    .replace(/[—–]/g, ", ")
    .replace(/(\p{L})-(\p{L})/gu, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= maxChars) {
    return cleaned;
  }

  const slice = cleaned.slice(0, maxChars);
  const minBoundary = Math.floor(maxChars * 0.5);
  let sentenceEnd = -1;
  for (let i = slice.length - 1; i >= minBoundary; i--) {
    const ch = slice[i];
    if (ch === "." || ch === "!" || ch === "?" || ch === "।") {
      sentenceEnd = i;
      break;
    }
  }
  if (sentenceEnd !== -1) {
    return slice.slice(0, sentenceEnd + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > minBoundary ? slice.slice(0, lastSpace) : slice).trim();
}

function pcm16ToWav(pcmBuffer: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

async function narrateForFarmer(
  text: string,
  lang: Language,
  requestSignal: AbortSignal
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || text.length < 35) return text;

  const ai = new GoogleGenAI({ apiKey });
  const prompt =
    lang === "bn"
      ? `আপনি একজন অভিজ্ঞ, আন্তরিক বাংলাদেশি কৃষি ও পশু চিকিৎসক পরামর্শদাতা। নিচের তথ্যগুলো হুবহু পড়ে না শুনিয়ে, একজন কৃষকের সাথে সরাসরি কথা বলার মতো সহজ, স্বাভাবিক ও মানবিক বাংলায় (৩ থেকে ৫টি সংক্ষিপ্ত বাক্যে) বুঝিয়ে বলুন। কোনো বুলেট পয়েন্ট, নম্বর, শিরোনাম বা বাড়তি ওষুধের নাম যোগ করবেন না:\n\n${text}`
      : `You are a warm, experienced agricultural and veterinary advisor speaking directly to a farmer. Do NOT read the text verbatim or use headings/bullet numbers. Naturally narrate the key situation and practical next steps in 3 to 5 warm, conversational spoken sentences without adding any medicines or dosages:\n\n${text}`;

  for (const model of ["gemini-3.5-flash-lite", "gemini-2.5-flash"]) {
    if (requestSignal.aborted) return text;
    const controller = new AbortController();
    const onAbort = () =>
      controller.abort(new DOMException("Aborted", "AbortError"));
    requestSignal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(
      () => controller.abort(new DOMException("Narrate timed out", "AbortError")),
      NARRATE_TIMEOUT_MS
    );

    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { abortSignal: controller.signal },
      });
      const narrated = sanitizeSpeechText(response.text || "", MAX_TTS_CHARS);
      if (narrated.length >= 25) {
        return narrated;
      }
    } catch {
      // Fall through to next model or conversational baseline
    } finally {
      clearTimeout(timer);
      requestSignal.removeEventListener("abort", onAbort);
    }
  }
  return text;
}

async function synthesizeWithGeminiTts(
  text: string,
  lang: Language,
  requestSignal: AbortSignal
): Promise<Buffer> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY");
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_TTS_MODEL?.trim() || "gemini-3.8-flash-tts";
  const voice = lang === "bn" ? "Aoede" : "Kore";
  const prompt =
    lang === "bn"
      ? `Read the following Bangladeshi Bangla agricultural advice naturally, warmly, and clearly without adding extra words:\n${text}`
      : `Read the following agricultural advice naturally, warmly, and clearly without adding extra words:\n${text}`;

  const controller = new AbortController();
  const onAbort = () =>
    controller.abort(new DOMException("Client aborted", "AbortError"));
  requestSignal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(
    () => controller.abort(new DOMException("Gemini TTS timed out", "AbortError")),
    GEMINI_TTS_TIMEOUT_MS
  );

  try {
    const interaction = await ai.interactions.create(
      {
        model,
        input: prompt,
        response_modalities: ["audio"],
        generation_config: {
          speech_config: { voice },
        },
      } as Parameters<typeof ai.interactions.create>[0],
      { signal: controller.signal, retries: { strategy: "none" } }
    );

    const outputs =
      "outputs" in interaction && Array.isArray(interaction.outputs)
        ? interaction.outputs
        : [];
    const audioOutput = outputs.find(
      (item): item is { type: "audio"; data: string; mime_type?: string } =>
        Boolean(item) &&
        typeof item === "object" &&
        (item as { type?: unknown }).type === "audio" &&
        typeof (item as { data?: unknown }).data === "string"
    );

    if (!audioOutput?.data) {
      throw new Error("Gemini TTS returned no audio output");
    }

    const rawBytes = Buffer.from(audioOutput.data, "base64");
    if (rawBytes.length < 100) {
      throw new Error(`Gemini TTS returned empty audio (${rawBytes.length} bytes)`);
    }

    const isWav =
      rawBytes.length >= 4 && rawBytes.subarray(0, 4).toString("ascii") === "RIFF";
    if (isWav) {
      return rawBytes;
    }

    const mime = (audioOutput.mime_type || "").toLowerCase();
    const rateMatch = mime.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
    return pcm16ToWav(rawBytes, sampleRate, 1);
  } finally {
    clearTimeout(timer);
    requestSignal.removeEventListener("abort", onAbort);
  }
}

async function synthesizeWithElevenLabsTts(
  text: string,
  signal: AbortSignal
): Promise<Buffer> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing ELEVENLABS_API_KEY");
  }
  // Roger (premade free-tier multilingual voice supporting Bangla & English via eleven_multilingual_v2)
  const voiceId =
    process.env.ELEVENLABS_VOICE_ID?.trim() || "CwhRBWXzGAHq8TQ4Fs17";

  const controller = new AbortController();
  const onAbort = () =>
    controller.abort(new DOMException("Client aborted", "AbortError"));
  signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(
    () =>
      controller.abort(new DOMException("ElevenLabs TTS timed out", "AbortError")),
    12000
  );

  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
        }),
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(
        `ElevenLabs TTS HTTP ${res.status}: ${errText.slice(0, 140)}`
      );
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 100) {
      throw new Error(
        `ElevenLabs TTS returned empty audio (${buf.length} bytes)`
      );
    }
    return buf;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function synthesizeWithAzureTts(
  text: string,
  lang: Language,
  voice: string,
  signal: AbortSignal
): Promise<Buffer> {
  const azureKey = process.env.AZURE_SPEECH_KEY?.trim();
  if (!azureKey) {
    throw new Error("Missing AZURE_SPEECH_KEY");
  }
  const region = process.env.AZURE_SPEECH_REGION?.trim() || "southeastasia";
  const xmlLang = lang === "bn" ? "bn-BD" : "en-US";
  const ssml = `<speak version='1.0' xml:lang='${xmlLang}'><voice xml:lang='${xmlLang}' name='${voice}'>${escapeXml(text)}</voice></speak>`;

  const controller = new AbortController();
  const onAbort = () =>
    controller.abort(new DOMException("Client aborted", "AbortError"));
  signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(
    () => controller.abort(new DOMException("Azure TTS timed out", "AbortError")),
    12000
  );

  try {
    const res = await fetch(
      `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": azureKey,
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
          "User-Agent": "KrishiAid",
        },
        body: ssml,
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Azure TTS HTTP ${res.status}: ${errText.slice(0, 120)}`);
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 100) {
      throw new Error(`Azure TTS returned empty audio (${buf.length} bytes)`);
    }
    return buf;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

async function synthesizeWithEdgeTts(
  text: string,
  voice: string,
  signal: AbortSignal
): Promise<Buffer> {
  if (activeEdgeTtsCount >= MAX_CONCURRENT_EDGE_TTS) {
    throw new Error("Local TTS concurrency limit reached");
  }
  activeEdgeTtsCount += 1;
  const jobId = randomUUID();
  const txtPath = path.join(os.tmpdir(), `krishiaid_tts_${jobId}.txt`);
  const mp3Path = path.join(os.tmpdir(), `krishiaid_tts_${jobId}.mp3`);

  try {
    fs.writeFileSync(txtPath, text, { encoding: "utf8", mode: 0o600 });
    await execFileAsync(
      "python",
      [
        "-m",
        "edge_tts",
        "--voice",
        voice,
        "--file",
        txtPath,
        "--write-media",
        mp3Path,
      ],
      {
        timeout: EDGE_TTS_TIMEOUT_MS,
        signal,
        windowsHide: true,
      }
    );

    if (!fs.existsSync(mp3Path)) {
      throw new Error(`edge-tts produced no audio file for ${voice}`);
    }
    const buf = fs.readFileSync(mp3Path);
    if (buf.length < 100) {
      throw new Error(`edge-tts produced empty audio (${buf.length} bytes) for ${voice}`);
    }
    return buf;
  } finally {
    activeEdgeTtsCount = Math.max(0, activeEdgeTtsCount - 1);
    try {
      if (fs.existsSync(txtPath)) fs.unlinkSync(txtPath);
    } catch {
      // Ignore cleanup error
    }
    try {
      if (fs.existsSync(mp3Path)) fs.unlinkSync(mp3Path);
    } catch {
      // Ignore cleanup error
    }
  }
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`tts:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many voice requests. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  const parsed = await readJsonWithLimit<{ text?: unknown; lang?: unknown }>(
    request,
    16 * 1024
  );
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: parsed.status }
    );
  }
  const body = parsed.data;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const rawText = typeof body.text === "string" ? body.text.trim() : "";
  const lang: Language = body.lang === "en" ? "en" : "bn";
  const text = sanitizeSpeechText(rawText, MAX_TTS_CHARS);

  if (!text) {
    return NextResponse.json(
      { error: "Text is required for speech synthesis." },
      { status: 400 }
    );
  }

  const cacheKey = `${lang}:${text}`;
  const cached = readFromCache(cacheKey);
  if (cached) {
    return new NextResponse(new Uint8Array(cached.buffer), {
      status: 200,
      headers: {
        "Content-Type": cached.contentType,
        "X-TTS-Provider": cached.provider,
        "Cache-Control": "no-store",
      },
    });
  }

  // Rewrite into warm, human-like conversational narration (cached under original cacheKey)
  const spokenText = await narrateForFarmer(text, lang, request.signal);

  // 1. Primary: Gemini TTS (6s timeout)
  try {
    const wavBuffer = await synthesizeWithGeminiTts(spokenText, lang, request.signal);
    const entry: CachedTtsAudio = {
      buffer: wavBuffer,
      contentType: "audio/wav",
      provider: "gemini",
    };
    setTtsCache(cacheKey, entry);
    return new NextResponse(new Uint8Array(wavBuffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "X-TTS-Provider": "gemini",
        "Cache-Control": "no-store",
      },
    });
  } catch (geminiErr) {
    if (request.signal.aborted) {
      return NextResponse.json({ error: "Request aborted." }, { status: 499 });
    }
    const reason =
      geminiErr instanceof Error ? geminiErr.message.slice(0, 140) : String(geminiErr);
    console.warn(`[KrishiAid TTS] Gemini primary failed (${reason}); using edge-fallback.`);
  }

  // 2. For Bangla, prefer native bn-BD-NabanitaNeural (Azure or local edge-tts) before ElevenLabs,
  // because ElevenLabs premade English voices struggle with Bengali pronunciation.
  // For English, prefer ElevenLabs (Vercel-compatible) first.
  const voices = EDGE_VOICES_BY_LANG[lang];

  if (lang === "en" && process.env.ELEVENLABS_API_KEY?.trim()) {
    try {
      const mp3Buffer = await synthesizeWithElevenLabsTts(spokenText, request.signal);
      const entry: CachedTtsAudio = {
        buffer: mp3Buffer,
        contentType: "audio/mpeg",
        provider: "elevenlabs-fallback",
      };
      setTtsCache(cacheKey, entry);
      return new NextResponse(new Uint8Array(mp3Buffer), {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "X-TTS-Provider": "elevenlabs-fallback",
          "Cache-Control": "no-store",
        },
      });
    } catch (err) {
      console.warn("[KrishiAid TTS] ElevenLabs fallback failed:", err);
      if (request.signal.aborted) {
        return NextResponse.json({ error: "Request aborted." }, { status: 499 });
      }
    }
  }

  // 3. Azure Speech Services REST API (Vercel-compatible native bn-BD-NabanitaNeural / en-US-AriaNeural)
  if (process.env.AZURE_SPEECH_KEY?.trim()) {
    for (const voice of voices) {
      if (request.signal.aborted) {
        return NextResponse.json({ error: "Request aborted." }, { status: 499 });
      }
      try {
        const mp3Buffer = await synthesizeWithAzureTts(
          spokenText,
          lang,
          voice,
          request.signal
        );
        const entry: CachedTtsAudio = {
          buffer: mp3Buffer,
          contentType: "audio/mpeg",
          provider: "azure-fallback",
        };
        setTtsCache(cacheKey, entry);
        return new NextResponse(new Uint8Array(mp3Buffer), {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "X-TTS-Provider": "azure-fallback",
            "Cache-Control": "no-store",
          },
        });
      } catch (err) {
        console.warn(`[KrishiAid TTS] Azure fallback (${voice}) failed:`, err);
        if (request.signal.aborted) {
          return NextResponse.json({ error: "Request aborted." }, { status: 499 });
        }
      }
    }
  }

  // 4. Local Python edge-tts (native bn-BD-NabanitaNeural / en-US-AriaNeural)
  let lastEdgeError: unknown = null;

  for (const voice of voices) {
    if (request.signal.aborted) {
      return NextResponse.json({ error: "Request aborted." }, { status: 499 });
    }
    try {
      const mp3Buffer = await synthesizeWithEdgeTts(spokenText, voice, request.signal);
      const entry: CachedTtsAudio = {
        buffer: mp3Buffer,
        contentType: "audio/mpeg",
        provider: "edge-fallback",
      };
      setTtsCache(cacheKey, entry);
      return new NextResponse(new Uint8Array(mp3Buffer), {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "X-TTS-Provider": "edge-fallback",
          "Cache-Control": "no-store",
        },
      });
    } catch (err) {
      lastEdgeError = err;
      console.warn(`[KrishiAid TTS] Edge fallback (${voice}) failed:`, err);
      if (request.signal.aborted) {
        return NextResponse.json({ error: "Request aborted." }, { status: 499 });
      }
    }
  }

  // 5. Last server-side fallback for Bangla (e.g. on Vercel without Python edge-tts)
  if (lang === "bn" && process.env.ELEVENLABS_API_KEY?.trim()) {
    try {
      const mp3Buffer = await synthesizeWithElevenLabsTts(spokenText, request.signal);
      const entry: CachedTtsAudio = {
        buffer: mp3Buffer,
        contentType: "audio/mpeg",
        provider: "elevenlabs-fallback",
      };
      setTtsCache(cacheKey, entry);
      return new NextResponse(new Uint8Array(mp3Buffer), {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "X-TTS-Provider": "elevenlabs-fallback",
          "Cache-Control": "no-store",
        },
      });
    } catch (err) {
      lastEdgeError = err;
      console.warn("[KrishiAid TTS] ElevenLabs Bangla last-resort fallback failed:", err);
      if (request.signal.aborted) {
        return NextResponse.json({ error: "Request aborted." }, { status: 499 });
      }
    }
  }

  console.error("KrishiAid TTS failed for both Gemini and Edge fallback:", lastEdgeError);
  return NextResponse.json(
    {
      error: "Could not synthesize speech right now.",
      code: "TTS_ERROR",
    },
    { status: 502 }
  );
}
