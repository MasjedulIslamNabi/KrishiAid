import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { CorrectionEntry, TriageCategory } from "@/lib/triage-types";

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

export interface PriorityCondition {
  id: string;
  category: "Cattle" | "Goat" | "Rice" | "Vegetable" | "Poultry";
  english_name: string;
  bangla_name: string;
  visual_symptoms: string[];
  voice_symptoms: string[];
  urgency_tier: "Low" | "Moderate" | "Urgent";
}

const DATA_DIR = path.join(process.cwd(), "data");
const PRIORITY_CONDITIONS_PATH = path.join(DATA_DIR, "bd_priority_conditions.json");
const REPO_MEMORY_PATH = path.join(DATA_DIR, "corrections_memory.json");
const TMP_MEMORY_PATH = path.join(os.tmpdir(), "krishiaid_corrections_memory.json");

function getReadableMemoryPath(): string {
  if (fs.existsSync(TMP_MEMORY_PATH)) return TMP_MEMORY_PATH;
  return REPO_MEMORY_PATH;
}

export function loadPriorityConditions(category?: TriageCategory): PriorityCondition[] {
  try {
    if (!fs.existsSync(PRIORITY_CONDITIONS_PATH)) return [];
    const raw = fs.readFileSync(PRIORITY_CONDITIONS_PATH, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const all = parsed as PriorityCondition[];
    if (!category || category === "Unknown") return all;
    if (category === "Crop") {
      return all.filter((c) => c.category === "Rice" || c.category === "Vegetable");
    }
    if (category === "Livestock") {
      return all.filter(
        (c) => c.category === "Cattle" || c.category === "Goat" || c.category === "Poultry"
      );
    }
    return all.filter((c) => c.category === category);
  } catch {
    return [];
  }
}

export function readCorrectionsMemory(): CorrectionEntry[] {
  try {
    const filePath = getReadableMemoryPath();
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item): CorrectionEntry | null => {
        if (!item || typeof item !== "object") return null;
        const obj = item as Record<string, unknown>;
        const observedSymptoms =
          typeof obj.observed_symptoms === "string"
            ? obj.observed_symptoms
            : typeof obj.symptoms === "string"
              ? obj.symptoms
              : "";
        if (
          !observedSymptoms ||
          typeof obj.ai_guess !== "string" ||
          typeof obj.user_correction !== "string" ||
          typeof obj.timestamp !== "string"
        ) {
          return null;
        }
        const rawCat = typeof obj.category === "string" ? (obj.category as TriageCategory) : "Unknown";
        return {
          timestamp: obj.timestamp,
          category: VALID_CATEGORIES.has(rawCat) ? rawCat : "Unknown",
          observed_symptoms: observedSymptoms,
          ai_guess: obj.ai_guess,
          user_correction: obj.user_correction,
        };
      })
      .filter((entry): entry is CorrectionEntry => entry !== null);
  } catch {
    return [];
  }
}

export function appendCorrection(entry: CorrectionEntry): void {
  const existing = readCorrectionsMemory();
  const updated = [...existing, entry].slice(-200);
  const serialized = JSON.stringify(updated, null, 2);

  const writeAtomic = (targetPath: string) => {
    const tmpPath = `${targetPath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
    fs.writeFileSync(tmpPath, serialized, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmpPath, targetPath);
  };

  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    writeAtomic(REPO_MEMORY_PATH);
  } catch {
    // Fallback to tmpdir if deployment filesystem is read-only (e.g. Vercel serverless)
    writeAtomic(TMP_MEMORY_PATH);
  }
}

export function findRelevantCorrections(
  symptoms: string[],
  candidates: string[]
): CorrectionEntry[] {
  const all = readCorrectionsMemory();
  if (all.length === 0) return [];

  const tokens = new Set(
    [...symptoms, ...candidates]
      .join(" ")
      .toLowerCase()
      .split(/[\s,.;:!?()]+/)
      .filter((t) => t.length >= 3)
  );

  if (tokens.size === 0) {
    return all.slice(-3);
  }

  const scored = all
    .map((entry) => {
      const haystack =
        `${entry.category} ${entry.observed_symptoms} ${entry.ai_guess} ${entry.user_correction}`.toLowerCase();
      let score = 0;
      for (const token of tokens) {
        if (haystack.includes(token)) score++;
      }
      return { entry, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 5).map((s) => s.entry);
}
