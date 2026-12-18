import { NextResponse } from "next/server";
import { appendCorrection } from "@/lib/memoryStore";
import {
  checkRateLimit,
  getClientIp,
  neutralizePromptText,
  readJsonWithLimit,
} from "@/lib/security";
import type { TriageCategory } from "@/lib/triage-types";

const VALID_CATEGORIES = new Set<TriageCategory>([
  "Cattle",
  "Goat",
  "Rice",
  "Vegetable",
  "Poultry",
  "Crop",
  "Livestock",
  "Unknown",
]);

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`feedback:${ip}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many feedback requests. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  const parsed = await readJsonWithLimit<{
    timestamp?: unknown;
    category?: unknown;
    observed_symptoms?: unknown;
    symptoms?: unknown;
    ai_guess?: unknown;
    is_accurate?: unknown;
    user_correction?: unknown;
  }>(request, 16 * 1024);

  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: parsed.status }
    );
  }

  const body = parsed.data;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const isAccurate = body.is_accurate === true;
  if (isAccurate) {
    return NextResponse.json({ ok: true, saved: false }, { status: 200 });
  }

  const rawCategory =
    typeof body.category === "string"
      ? (body.category.trim() as TriageCategory)
      : "Unknown";
  const category: TriageCategory = VALID_CATEGORIES.has(rawCategory)
    ? rawCategory
    : "Unknown";

  const rawSymptoms =
    typeof body.observed_symptoms === "string" && body.observed_symptoms.trim()
      ? body.observed_symptoms
      : typeof body.symptoms === "string"
        ? body.symptoms
        : "";
  const observedSymptoms = neutralizePromptText(rawSymptoms, 500);
  const aiGuess =
    typeof body.ai_guess === "string"
      ? neutralizePromptText(body.ai_guess, 200)
      : "";
  const userCorrection =
    typeof body.user_correction === "string"
      ? neutralizePromptText(body.user_correction, 200)
      : "";

  if (!observedSymptoms || !aiGuess || !userCorrection) {
    return NextResponse.json(
      {
        error: "observed_symptoms, ai_guess, and user_correction are required.",
      },
      { status: 400 }
    );
  }

  const rawTs = typeof body.timestamp === "string" ? body.timestamp.trim() : "";
  const timestamp =
    rawTs && !Number.isNaN(Date.parse(rawTs))
      ? new Date(rawTs).toISOString()
      : new Date().toISOString();

  try {
    appendCorrection({
      timestamp,
      category,
      observed_symptoms: observedSymptoms,
      ai_guess: aiGuess,
      user_correction: userCorrection,
    });
    return NextResponse.json({ ok: true, saved: true }, { status: 200 });
  } catch (err) {
    console.error(
      "KrishiAid feedback save error:",
      err instanceof Error ? err.message : "Unknown error"
    );
    return NextResponse.json(
      { error: "Could not save correction right now." },
      { status: 500 }
    );
  }
}
