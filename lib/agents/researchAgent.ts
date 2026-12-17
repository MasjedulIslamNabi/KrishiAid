import { GoogleGenAI } from "@google/genai";
import {
  findRelevantCorrections,
  loadPriorityConditions,
} from "@/lib/memoryStore";
import type { CandidateIssue } from "@/lib/agents/triageAgent";
import type {
  CorrectionEntry,
  GroundingSource,
  TriageCategory,
} from "@/lib/triage-types";

export interface ResearchFindings {
  summary: string;
  verified_symptoms: string[];
  non_chemical_steps: string[];
  when_to_call_expert: string;
  is_zoonotic: boolean;
  is_notifiable: boolean;
  biosecurity_notes: string;
  past_corrections_applied: CorrectionEntry[];
  sources: GroundingSource[];
}

export async function runResearchAgent(params: {
  ai: GoogleGenAI;
  requestSignal: AbortSignal;
  category: TriageCategory;
  observedSymptoms: string[];
  topCandidates: CandidateIssue[];
}): Promise<ResearchFindings> {
  const candidateNames = params.topCandidates.map((c) => c.name);
  const pastCorrections = findRelevantCorrections(
    params.observedSymptoms,
    candidateNames
  );

  const correctionContext =
    pastCorrections.length > 0
      ? `\nPAST VERIFIED FARMER/VET CORRECTIONS FROM MEMORY (give high weight if symptoms match):\n${pastCorrections
          .map(
            (c) =>
              `- Category: ${c.category} | Symptoms: "${c.observed_symptoms}" | Previous AI guess: "${c.ai_guess}" -> Actual verified issue: "${c.user_correction}"`
          )
          .join("\n")}`
      : "";

  const seedConditions = loadPriorityConditions(params.category);
  const seedContext =
    seedConditions.length > 0
      ? `\nBANGLADESH PRIORITY CONDITIONS REFERENCE SEED (reference only, NOT a limit — if symptoms point elsewhere, search beyond this list):\n${seedConditions
          .map(
            (c) =>
              `- ${c.english_name} (${c.bangla_name}) [${c.urgency_tier}]: ${c.visual_symptoms.join("; ")}`
          )
          .join("\n")}`
      : "";

  const queryPrompt = `You are Step 2 (Live Veterinary & Agricultural Knowledge Researcher).
Category: ${params.category}
Observed physical clues: ${params.observedSymptoms.join("; ")}
Top candidate(s): ${candidateNames.join(", ") || "Unknown"}${seedContext}${correctionContext}

Use Google Search to look up verified veterinary/agronomic facts (FAO, WOAH, CABI, Plantwise, BARC, DLS/DAE Bangladesh extension guides) for the candidate(s) above — especially if the condition falls outside the reference seed list.
Provide a concise factual briefing covering:
1. Typical real-world visual/clinical symptoms of each candidate (so a critic can verify if they match the observed clues).
2. Safe, immediate NON-CHEMICAL isolation, hygiene, and farm-management steps (NO antibiotic/pesticide names or dosages).
3. Whether it is zoonotic (transmissible to humans) or a high-consequence notifiable/fast-spreading emergency (and any critical carcass/milk/quarantine biosecurity rules).
4. Clear criteria for when to call a licensed veterinarian or agricultural extension officer.`;

  const models = Array.from(
    new Set([
      process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
      "gemini-2.5-flash",
    ])
  );

  for (let i = 0; i < models.length; i++) {
    if (params.requestSignal.aborted) {
      throw new DOMException("Client aborted", "AbortError");
    }
    const model = models[i];
    const searchController = new AbortController();
    const onAbort = () =>
      searchController.abort(new DOMException("Client aborted", "AbortError"));
    params.requestSignal.addEventListener("abort", onAbort, { once: true });
    const searchTimer = setTimeout(
      () => searchController.abort(new DOMException("Search timed out", "AbortError")),
      9000
    );
    try {
      const response = await params.ai.models.generateContent({
        model,
        contents: queryPrompt,
        config: {
          tools: [{ googleSearch: {} }],
          abortSignal: searchController.signal,
        },
      });

      const text = response.text?.trim() || "";
      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];

      const seenUrls = new Set<string>();
      const sources: GroundingSource[] = [];
      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        const title = chunk.web?.title;
        if (uri && !seenUrls.has(uri)) {
          seenUrls.add(uri);
          sources.push({
            title: title?.trim() || new URL(uri).hostname,
            url: uri,
          });
        }
        if (sources.length >= 4) break;
      }

      if (text) {
        return {
          summary: text,
          verified_symptoms: [],
          non_chemical_steps: [],
          when_to_call_expert: "",
          is_zoonotic: /zoonotic|transmissible to humans|anthrax|rabies|bird flu|hpai/i.test(
            text
          ),
          is_notifiable: /notifiable|quarantine|woah|outbreak|anthrax|fmd|foot-and-mouth|ppr|lumpy skin|late blight|wheat blast/i.test(
            text
          ),
          biosecurity_notes: "",
          past_corrections_applied: pastCorrections,
          sources,
        };
      }
    } catch (err) {
      console.warn(`researchAgent (${model}) failed:`, err);
      if (params.requestSignal.aborted) {
        throw err;
      }
    } finally {
      clearTimeout(searchTimer);
      params.requestSignal.removeEventListener("abort", onAbort);
    }
  }

  const seedBrief =
    seedConditions.length > 0
      ? ` Reference seed context: ${seedConditions
          .slice(0, 4)
          .map((c) => `${c.english_name} (${c.bangla_name}): ${c.visual_symptoms.join("; ")}`)
          .join(" | ")}`
      : "";

  return {
    summary: `No external search results available; evaluate conservatively based on observed clues: ${params.observedSymptoms.join(", ")}.${seedBrief}`,
    verified_symptoms: [],
    non_chemical_steps: [],
    when_to_call_expert:
      "Consult a licensed veterinarian or Upazila Agriculture Officer for confirmation.",
    is_zoonotic: false,
    is_notifiable: false,
    biosecurity_notes: "",
    past_corrections_applied: pastCorrections,
    sources: [],
  };
}
