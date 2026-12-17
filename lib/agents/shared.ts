import { GoogleGenAI } from "@google/genai";

export type MultimodalInputPart =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mime_type: string }
  | { type: "audio"; data: string; mime_type: string };

export const EXACT_DISCLAIMER =
  "AI triage guidance only—not a substitute for a licensed vet or agricultural officer." as const;

export function getModelsToTry(): string[] {
  const primary = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  return Array.from(new Set([primary, "gemini-2.5-flash"]));
}

export function parseJsonFromOutput(text: string | undefined): unknown {
  if (!text) return null;
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const cleaned = trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      const firstBrace = cleaned.indexOf("{");
      const lastBrace = cleaned.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
          return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
        } catch {
          return null;
        }
      }
      return null;
    }
  }
}

function getErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const obj = err as { status?: unknown; statusCode?: unknown };
  if (typeof obj.status === "number") return obj.status;
  if (typeof obj.statusCode === "number") return obj.statusCode;
  return undefined;
}

export function isAuthClientError(err: unknown): boolean {
  const status = getErrorStatus(err);
  return status === 401 || status === 403;
}

export async function runStructuredAgent<T>(params: {
  ai: GoogleGenAI;
  requestSignal: AbortSignal;
  systemInstruction: string;
  inputs: string | MultimodalInputPart[];
  schema: Record<string, unknown>;
  validate: (parsed: unknown) => T | null;
  agentName: string;
  timeoutMs?: number;
}): Promise<T> {
  const models = getModelsToTry();
  let lastError: unknown = null;

  for (let i = 0; i < models.length; i++) {
    if (params.requestSignal.aborted) {
      throw new DOMException("Client aborted", "AbortError");
    }
    const model = models[i];
    const controller = new AbortController();
    const onAbort = () =>
      controller.abort(new DOMException("Client aborted", "AbortError"));
    params.requestSignal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(
      () => controller.abort(new DOMException("Timed out", "AbortError")),
      params.timeoutMs ?? (i === 0 ? 15000 : 18000)
    );

    try {
      const interaction = await params.ai.interactions.create(
        {
          model,
          system_instruction: params.systemInstruction,
          input: params.inputs as Parameters<
            typeof params.ai.interactions.create
          >[0]["input"],
          ...(model.startsWith("gemini-4")
            ? { generation_config: { thinking_level: "low" } }
            : {}),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: params.schema,
          },
        } as Parameters<typeof params.ai.interactions.create>[0],
        { signal: controller.signal, retries: { strategy: "none" } }
      );

      const rawText =
        "output_text" in interaction ? interaction.output_text : undefined;
      const parsed = parseJsonFromOutput(rawText);
      const validated = params.validate(parsed);
      if (validated) return validated;

      lastError = new Error(
        `${params.agentName} (${model}) returned invalid JSON: ${rawText?.slice(0, 160)}`
      );
      console.warn(lastError);
    } catch (err) {
      lastError = err;
      const status = getErrorStatus(err);
      console.warn(`${params.agentName} (${model}) failed:`, err);
      if (params.requestSignal.aborted || isAuthClientError(err)) {
        break;
      }
      if (status === 503) {
        await new Promise((r) => setTimeout(r, 600));
        if (!params.requestSignal.aborted) {
          try {
            const retryInteraction = await params.ai.interactions.create(
              {
                model,
                system_instruction: params.systemInstruction,
                input: params.inputs as Parameters<
                  typeof params.ai.interactions.create
                >[0]["input"],
                response_format: {
                  type: "text",
                  mime_type: "application/json",
                  schema: params.schema,
                },
              } as Parameters<typeof params.ai.interactions.create>[0],
              { signal: params.requestSignal, retries: { strategy: "none" } }
            );
            const rawRetry =
              "output_text" in retryInteraction
                ? retryInteraction.output_text
                : undefined;
            const validatedRetry = params.validate(parseJsonFromOutput(rawRetry));
            if (validatedRetry) return validatedRetry;
          } catch (retryErr) {
            lastError = retryErr;
          }
        }
      }
    } finally {
      clearTimeout(timer);
      params.requestSignal.removeEventListener("abort", onAbort);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`${params.agentName} failed`);
}
