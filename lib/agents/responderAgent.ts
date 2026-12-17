import { GoogleGenAI } from "@google/genai";
import { EXACT_DISCLAIMER, runStructuredAgent } from "@/lib/agents/shared";
import { stripChemicalsAndDosages } from "@/lib/agents/criticAgent";
import type { CriticReview } from "@/lib/agents/criticAgent";
import type { TriageExtraction } from "@/lib/agents/triageAgent";
import type {
  GroundingSource,
  Language,
  TriageCategory,
  TriageConfidence,
  TriageResult,
  TriageSeverity,
} from "@/lib/triage-types";

const RESPONDER_SCHEMA = {
  type: "object",
  required: [
    "possible_issue",
    "understood_symptoms",
    "differential_issues",
    "follow_up_questions",
    "biosecurity_action",
    "immediate_steps",
    "when_to_call_vet_or_officer",
  ],
  properties: {
    possible_issue: { type: "string" },
    understood_symptoms: { type: "string" },
    differential_issues: {
      type: "array",
      maxItems: 2,
      items: { type: "string" },
    },
    follow_up_questions: {
      type: "array",
      maxItems: 3,
      items: { type: "string" },
    },
    biosecurity_action: { type: "string" },
    immediate_steps: {
      type: "array",
      minItems: 2,
      maxItems: 4,
      items: { type: "string" },
    },
    when_to_call_vet_or_officer: { type: "string" },
  },
};

export async function runResponderAgent(params: {
  ai: GoogleGenAI;
  requestSignal: AbortSignal;
  lang: Language;
  extraction: TriageExtraction;
  critic: CriticReview;
  sources: GroundingSource[];
}): Promise<TriageResult> {
  const languageDirective =
    params.lang === "bn"
      ? `Write ALL output fields in SIMPLE, WARM, EVERYDAY BANGLA (সহজ চলিত বাংলা, short clear sentences). Address the farmer directly ("আপনার..."). Put the common Bangla disease name first if one exists (e.g., "ক্ষুরা রোগ (FMD)" or "ধানের বাদামী দাগ রোগ"), and NEVER leave untranslated Latin/medical jargon alone in differential_issues.`
      : `Write ALL output fields in clear, warm, simple English (short sentences, addressing the farmer directly in second person: "You reported..." / "Your crop...").`;

  const systemInstruction = `You are Step 4 (Plain-Language Formatter) for KrishiAid.
${languageDirective}
- Format the verified Critic output cleanly for the farmer's Triage Card.
- Do NOT invent new diseases or add any medicines, pesticides, or chemical doses.
- Keep "immediate_steps" to 2–4 concise, actionable bullet points.`;

  const inputPrompt = `Format this verified triage assessment into ${params.lang === "bn" ? "Bangla (bn)" : "English (en)"}:
- Issue: ${params.critic.final_issue_name}
- Farmer summary: ${params.extraction.user_reported_summary}
- Differentials: ${params.critic.differential_issues.join(", ") || "None"}
- Immediate steps: ${params.critic.safe_immediate_steps.join(" | ")}
- Follow-up questions: ${params.critic.follow_up_questions.join(" | ") || "None"}
- Biosecurity action: ${params.critic.biosecurity_action || ""}
- When to call vet/officer: ${params.critic.when_to_call_vet_or_officer}`;

  const formatted = await runStructuredAgent<{
    possible_issue: string;
    understood_symptoms: string;
    differential_issues: string[];
    follow_up_questions: string[];
    biosecurity_action: string;
    immediate_steps: string[];
    when_to_call_vet_or_officer: string;
  }>({
    ai: params.ai,
    requestSignal: params.requestSignal,
    systemInstruction,
    inputs: inputPrompt,
    schema: RESPONDER_SCHEMA,
    validate: (raw) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
      const o = raw as Record<string, unknown>;
      if (typeof o.possible_issue !== "string" || !o.possible_issue.trim()) {
        return null;
      }
      if (
        typeof o.understood_symptoms !== "string" ||
        !o.understood_symptoms.trim()
      ) {
        return null;
      }
      if (
        typeof o.when_to_call_vet_or_officer !== "string" ||
        !o.when_to_call_vet_or_officer.trim()
      ) {
        return null;
      }
      const steps = Array.isArray(o.immediate_steps)
        ? o.immediate_steps.filter((s): s is string => typeof s === "string")
        : [];
      return {
        possible_issue: o.possible_issue.trim(),
        understood_symptoms: o.understood_symptoms.trim(),
        differential_issues: Array.isArray(o.differential_issues)
          ? o.differential_issues
              .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
              .map((d) => d.trim())
              .slice(0, 2)
          : [],
        follow_up_questions: Array.isArray(o.follow_up_questions)
          ? o.follow_up_questions
              .filter((q): q is string => typeof q === "string" && q.trim().length > 0)
              .map((q) => q.trim())
              .slice(0, 3)
          : [],
        biosecurity_action:
          typeof o.biosecurity_action === "string" ? o.biosecurity_action.trim() : "",
        immediate_steps: stripChemicalsAndDosages(steps),
        when_to_call_vet_or_officer: o.when_to_call_vet_or_officer.trim(),
      };
    },
    agentName: "responderAgent",
  });

  const category: TriageCategory = params.extraction.category;
  const severity: TriageSeverity = params.critic.recommended_severity;
  const confidence: TriageConfidence = params.critic.confidence_level;

  const finalFollowUps = params.critic.clarifying_question
    ? Array.from(
        new Set([params.critic.clarifying_question, ...formatted.follow_up_questions])
      ).slice(0, 3)
    : formatted.follow_up_questions;

  return {
    status: params.critic.status,
    clarifying_question: params.critic.clarifying_question,
    category,
    possible_issue: formatted.possible_issue,
    severity,
    confidence,
    needs_more_info:
      params.critic.status === "needs_clarification" ||
      !params.critic.symptoms_match ||
      confidence === "Low",
    differential_issues: formatted.differential_issues,
    follow_up_questions: finalFollowUps,
    one_health_alert: {
      is_zoonotic: params.critic.is_zoonotic,
      is_notifiable: params.critic.is_notifiable,
      biosecurity_action: formatted.biosecurity_action || null,
    },
    immediate_steps: formatted.immediate_steps,
    when_to_call_vet_or_officer: formatted.when_to_call_vet_or_officer,
    disclaimer: EXACT_DISCLAIMER,
    understood_symptoms: formatted.understood_symptoms,
    sources: params.sources,
  };
}
