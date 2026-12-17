export type Language = "bn" | "en";

export type TriageCategory =
  | "Cattle"
  | "Goat"
  | "Rice"
  | "Vegetable"
  | "Poultry"
  | "Crop"
  | "Livestock"
  | "Unknown";

export type TriageSeverity = "Low" | "Moderate" | "Urgent";

export type TriageConfidence = "High" | "Medium" | "Low";

export interface OneHealthAlert {
  is_zoonotic: boolean;
  is_notifiable: boolean;
  biosecurity_action: string | null;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface TriageResult {
  status?: "ok" | "needs_retake" | "needs_clarification";
  clarifying_question?: string | null;
  category: TriageCategory;
  possible_issue: string;
  severity: TriageSeverity;
  confidence: TriageConfidence;
  needs_more_info: boolean;
  differential_issues: string[];
  follow_up_questions: string[];
  one_health_alert: OneHealthAlert;
  immediate_steps: string[];
  when_to_call_vet_or_officer: string;
  disclaimer: "AI triage guidance only—not a substitute for a licensed vet or agricultural officer.";
  understood_symptoms: string;
  sources?: GroundingSource[];
}

export interface TriageErrorResponse {
  error: string;
  code:
    | "MISSING_INPUT"
    | "FILE_TOO_LARGE"
    | "UNSUPPORTED_MEDIA"
    | "MISSING_API_KEY"
    | "AI_ERROR"
    | "INVALID_REQUEST";
}

export interface CorrectionEntry {
  timestamp: string;
  category: TriageCategory;
  observed_symptoms: string;
  ai_guess: string;
  user_correction: string;
}
