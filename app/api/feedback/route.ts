import { NextResponse } from "next/server";
import { appendCorrection } from "@/lib/memoryStore";

export async function POST(request: Request) {
  let body: {
    timestamp?: unknown;
    category?: unknown;
    observed_symptoms?: unknown;
    symptoms?: unknown;
    ai_guess?: unknown;
    is_accurate?: unknown;
    user_correction?: unknown;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const isAccurate = body.is_accurate === true;
  if (isAccurate) {
    return NextResponse.json({ ok: true, saved: false }, { status: 200 });
  }

  const category =
    typeof body.category === "string" && body.category.trim()
      ? (body.category.trim() as import("@/lib/triage-types").TriageCategory)
      : "Unknown";
  const observedSymptoms =
    typeof body.observed_symptoms === "string" && body.observed_symptoms.trim()
      ? body.observed_symptoms.trim()
      : typeof body.symptoms === "string"
        ? body.symptoms.trim()
        : "";
  const aiGuess = typeof body.ai_guess === "string" ? body.ai_guess.trim() : "";
  const userCorrection =
    typeof body.user_correction === "string" ? body.user_correction.trim() : "";

  if (!observedSymptoms || !aiGuess || !userCorrection) {
    return NextResponse.json(
      {
        error: "observed_symptoms, ai_guess, and user_correction are required.",
      },
      { status: 400 }
    );
  }

  try {
    appendCorrection({
      timestamp:
        typeof body.timestamp === "string" && body.timestamp.trim()
          ? body.timestamp.trim()
          : new Date().toISOString(),
      category,
      observed_symptoms: observedSymptoms.slice(0, 500),
      ai_guess: aiGuess.slice(0, 200),
      user_correction: userCorrection.slice(0, 200),
    });
    return NextResponse.json({ ok: true, saved: true }, { status: 200 });
  } catch (err) {
    console.error("KrishiAid feedback save error:", err);
    return NextResponse.json(
      { error: "Could not save correction right now." },
      { status: 500 }
    );
  }
}
