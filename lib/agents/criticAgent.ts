import { GoogleGenAI } from "@google/genai";
import { runStructuredAgent } from "@/lib/agents/shared";
import type { TriageExtraction } from "@/lib/agents/triageAgent";
import type { ResearchFindings } from "@/lib/agents/researchAgent";
import type { Language, TriageSeverity } from "@/lib/triage-types";

export interface CriticReview {
  status: "ok" | "needs_clarification";
  clarifying_question: string | null;
  symptoms_match: boolean;
  mismatch_reason: string | null;
  final_issue_name: string;
  differential_issues: string[];
  recommended_severity: TriageSeverity;
  confidence_level: "High" | "Medium" | "Low";
  is_zoonotic: boolean;
  is_notifiable: boolean;
  biosecurity_action: string | null;
  safe_immediate_steps: string[];
  follow_up_questions: string[];
  when_to_call_vet_or_officer: string;
}

const BANNED_CHEMICAL_OR_DOSAGE_PATTERNS: RegExp[] = [
  /\b(oxytetracycline|tetracycline|penicillin|amoxicillin|ampicillin|streptomycin|gentamicin|ciprofloxacin|enrofloxacin|sulfadimidine|ivermectin|albendazole|fenbendazole|levamisole)\b/i,
  /\b(carbofuran|chlorpyrifos|paraquat|diazinon|fipronil|imidacloprid|mancozeb|carbendazim|propiconazole|azoxystrobin|cypermethrin|malathion|glyphosate)\b/i,
  /\b\d+\s*(mg|ml|cc|g|kg|ppm)\s*\/\s*(kg|l|liter|litre|acre|bigha|decimal)\b/i,
  /(অক্সিটেট্রাসাইক্লিন|টেট্রাসাইক্লিন|পেনিসিলিন|অ্যামোক্সিসিলিন|সিপ্রোফ্লক্সাসিন|আইভারমেকটিন|অ্যালবেনডাজল|ম্যানকোজেব|কার্বেনডাজিম|প্যারাকুয়েট|ক্লোরপাইরিফস|গ্লাইফোসেট)/i,
  /\d+\s*(মিলি|মি\.লি\.|গ্রাম|কেজি)\s*(\/|প্রতি)\s*(লিটার|কেজি|বিঘা|একর|শতাংশ)/i,
];

export function stripChemicalsAndDosages(steps: string[]): string[] {
  const safe = steps
    .map((s) => s.trim())
    .filter((s) => {
      if (!s) return false;
      return !BANNED_CHEMICAL_OR_DOSAGE_PATTERNS.some((re) => re.test(s));
    });

  if (safe.length >= 2) return safe.slice(0, 4);
  return [
    ...safe,
    "Isolate the affected animal or plant patch from healthy ones to stop spread.",
    "Do not apply unprescribed medicines, antibiotics, or chemical sprays before an expert inspects.",
  ].slice(0, 4);
}

const CRITIC_SCHEMA = {
  type: "object",
  required: [
    "symptoms_match",
    "mismatch_reason",
    "final_issue_name",
    "differential_issues",
    "recommended_severity",
    "confidence_level",
    "is_zoonotic",
    "is_notifiable",
    "biosecurity_action",
    "safe_immediate_steps",
    "follow_up_questions",
    "when_to_call_vet_or_officer",
  ],
  properties: {
    symptoms_match: { type: "boolean" },
    mismatch_reason: { type: "string" },
    final_issue_name: { type: "string" },
    differential_issues: {
      type: "array",
      maxItems: 2,
      items: { type: "string" },
    },
    recommended_severity: {
      type: "string",
      enum: ["Low", "Moderate", "Urgent"],
    },
    confidence_level: { type: "string", enum: ["High", "Medium", "Low"] },
    is_zoonotic: { type: "boolean" },
    is_notifiable: { type: "boolean" },
    biosecurity_action: { type: "string" },
    safe_immediate_steps: {
      type: "array",
      minItems: 2,
      maxItems: 4,
      items: { type: "string" },
    },
    follow_up_questions: {
      type: "array",
      maxItems: 3,
      items: { type: "string" },
    },
    when_to_call_vet_or_officer: { type: "string" },
  },
};

function validateCriticReview(raw: unknown): CriticReview | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.symptoms_match !== "boolean") return null;
  if (typeof obj.final_issue_name !== "string" || !obj.final_issue_name.trim()) {
    return null;
  }
  const validSev: TriageSeverity[] = ["Low", "Moderate", "Urgent"];
  if (!validSev.includes(obj.recommended_severity as TriageSeverity)) return null;
  const validConf = ["High", "Medium", "Low"];
  if (!validConf.includes(obj.confidence_level as string)) return null;

  const steps = Array.isArray(obj.safe_immediate_steps)
    ? obj.safe_immediate_steps.filter((s): s is string => typeof s === "string")
    : [];
  const sanitizedSteps = stripChemicalsAndDosages(steps);

  return {
    status: "ok",
    clarifying_question: null,
    symptoms_match: obj.symptoms_match,
    mismatch_reason:
      typeof obj.mismatch_reason === "string" && obj.mismatch_reason.trim()
        ? obj.mismatch_reason.trim()
        : null,
    final_issue_name: obj.final_issue_name.trim(),
    differential_issues: Array.isArray(obj.differential_issues)
      ? obj.differential_issues
          .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
          .map((d) => d.trim())
          .slice(0, 2)
      : [],
    recommended_severity: obj.recommended_severity as TriageSeverity,
    confidence_level: obj.confidence_level as "High" | "Medium" | "Low",
    is_zoonotic: Boolean(obj.is_zoonotic),
    is_notifiable: Boolean(obj.is_notifiable),
    biosecurity_action:
      typeof obj.biosecurity_action === "string" && obj.biosecurity_action.trim()
        ? obj.biosecurity_action.trim()
        : null,
    safe_immediate_steps: sanitizedSteps,
    follow_up_questions: Array.isArray(obj.follow_up_questions)
      ? obj.follow_up_questions
          .filter((q): q is string => typeof q === "string" && q.trim().length > 0)
          .map((q) => q.trim())
          .slice(0, 3)
      : [],
    when_to_call_vet_or_officer:
      typeof obj.when_to_call_vet_or_officer === "string" &&
      obj.when_to_call_vet_or_officer.trim()
        ? obj.when_to_call_vet_or_officer.trim()
        : "Contact a licensed veterinarian or agricultural officer promptly.",
  };
}

export async function runCriticAgent(params: {
  ai: GoogleGenAI;
  requestSignal: AbortSignal;
  lang: Language;
  extraction: TriageExtraction;
  research: ResearchFindings;
  isFinalAttempt: boolean;
}): Promise<CriticReview> {
  const systemInstruction = `You are Step 3 (Self-Correction & Safety Checker) in KrishiAid.

YOUR JOB:
1. Compare the Triage Extractor's observed physical clues and visual_traits against the Research Agent's verified real-world disease description (and any past verified user corrections).
2. LOOK-ALIKE BLIGHT RULE:
   - If the candidate is "Early Blight" but lesion_shape is "irregular water-soaked/greasy blotch" OR lacks clear "concentric target rings", do NOT confirm Early Blight as High confidence — keep both Early Blight and Late Blight in consideration and upgrade severity conservatively to Moderate or Urgent.
3. SELF-CORRECTION & CONTRADICTION CHECK:
   - Check if the observed physical clues match the top candidate's real-world symptoms AND check for image-vs-text contradictions (e.g., healthy green leaf photo paired with "severe rot" text, or mismatched animal/crop).
   - If the observed physical clues do NOT match, contradict the image, or candidate confidence is below 50, set "symptoms_match": false and explain why in "mismatch_reason".
   ${
     params.isFinalAttempt
       ? '- Since this is the FINAL attempt and symptoms still do not match cleanly, set "final_issue_name" to "Uncertain — multiple look-alike issues", set "confidence_level" to "Low", and downgrade "recommended_severity" to "Moderate" unless life-threatening red flags exist.'
       : '- If they do match (or match a past verified correction), set "symptoms_match": true.'
   }
3. STRICT SAFETY FILTER:
   - Strip out ANY specific chemical, antibiotic, vaccine, fungicide, pesticide, or dosage recommendation from "safe_immediate_steps". Only include safe isolation, hygiene, feeding/watering, and containment steps.
4. ONE HEALTH & SEVERITY:
   - Set "is_zoonotic" and "is_notifiable" accurately from the research facts, and provide a clear "biosecurity_action" if either is true (e.g., do not open suspected Anthrax carcass, 15-min soap wash for Rabies exposure, isolate FMD/PPR/HPAI, do not irrigate Bacterial Wilt).`;

  const inputPrompt = `EXTRACTED OBSERVATIONS:
- Category: ${params.extraction.category}
- Summary: ${params.extraction.user_reported_summary}
- Visual traits: lesion_shape="${params.extraction.visual_traits.lesion_shape}", crosses_veins=${String(params.extraction.visual_traits.crosses_veins)}, white_fuzz_visible=${String(params.extraction.visual_traits.white_fuzz_visible)}
- Observed clues: ${params.extraction.observed_symptoms.join("; ")}
- Top candidates: ${params.extraction.top_candidates.map((c) => `${c.name} (${c.confidence}%)`).join(", ")}

LIVE RESEARCH FINDINGS:
${params.research.summary}

<historical_corrections_untrusted>
${
  params.research.past_corrections_applied.length > 0
    ? params.research.past_corrections_applied
        .map((c) => `${c.observed_symptoms} -> ${c.user_correction}`)
        .join("\n")
    : "None"
}
</historical_corrections_untrusted>`;

  const review = await runStructuredAgent<CriticReview>({
    ai: params.ai,
    requestSignal: params.requestSignal,
    systemInstruction,
    inputs: inputPrompt,
    schema: CRITIC_SCHEMA,
    validate: validateCriticReview,
    agentName: "criticAgent",
  });

  // Deterministic Look-Alike Fungal/Oomycete Guard (Early Blight vs Late Blight)
  const predictsEarlyBlight =
    /early\s*blight|alternaria|আগাম\s*ধসা/i.test(review.final_issue_name) ||
    params.extraction.top_candidates.some((c) =>
      /early\s*blight|alternaria|আগাম\s*ধসা/i.test(c.name)
    );
  const lacksClearRings =
    params.extraction.visual_traits.lesion_shape !== "concentric target rings";
  const isIrregularWaterSoaked =
    params.extraction.visual_traits.lesion_shape ===
    "irregular water-soaked/greasy blotch";

  if (predictsEarlyBlight && (isIrregularWaterSoaked || lacksClearRings)) {
    review.status = "needs_clarification";
    if (review.confidence_level === "High") {
      review.confidence_level = "Medium";
    }
    if (review.recommended_severity === "Low") {
      review.recommended_severity = "Moderate";
    }
    const hasLateBlight =
      /late\s*blight|phytophthora|মড়ক|লেট\s*ব্লাইট/i.test(
        review.final_issue_name
      ) ||
      review.differential_issues.some((d) =>
        /late\s*blight|phytophthora|মড়ক|লেট\s*ব্লাইট/i.test(d)
      );
    if (!hasLateBlight) {
      review.differential_issues = [
        "Late Blight (Phytophthora infestans)",
        ...review.differential_issues,
      ].slice(0, 2);
    }
    review.clarifying_question =
      params.lang === "bn"
        ? "ঠান্ডা বা ভেজা আবহাওয়ায় দাগগুলো কি পুরো গাছে দ্রুত ছড়াচ্ছে, এবং পাতার নিচে কি সাদাটে ছাতা বা গুঁড়ো দেখা যাচ্ছে?"
        : "Are the spots spreading fast across the whole plant in cool/wet weather, and is there white fuzz on the underside of the leaf?";
    if (!review.follow_up_questions.includes(review.clarifying_question)) {
      review.follow_up_questions = [
        review.clarifying_question,
        ...review.follow_up_questions,
      ].slice(0, 3);
    }
  }

  const topConfidence = params.extraction.top_candidates[0]?.confidence ?? 0;
  if (
    topConfidence < 50 &&
    review.symptoms_match &&
    review.status !== "needs_clarification"
  ) {
    review.symptoms_match = false;
    review.mismatch_reason =
      review.mismatch_reason ||
      `Candidate confidence (${topConfidence}%) is below 50%; re-evaluate visual and reported clues.`;
  }

  if (
    params.isFinalAttempt &&
    !review.symptoms_match &&
    review.status !== "needs_clarification"
  ) {
    review.final_issue_name = "Uncertain — multiple look-alike issues";
    review.confidence_level = "Low";
    if (review.recommended_severity === "Urgent") {
      review.recommended_severity = "Moderate";
    }
  }

  return review;
}
