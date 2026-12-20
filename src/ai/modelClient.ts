// Model routing with local fallback. The harness never hard-depends on a
// hosted API: if QA_LLM_BASE_URL is set, an OpenAI-compatible endpoint is
// tried first; on any failure (or when unset) a deterministic local
// rule-based model answers. Every call is PHI-redacted and audit-logged.
import { redactPhi } from './guardrails.ts';
import { writeAudit } from './audit.ts';

export interface ModelReply {
  text: string;
  model: string;
  modelVersion: string;
  source: 'hosted' | 'local';
  latencyMs: number;
}

export const LOCAL_MODEL = 'local-rules';
export const LOCAL_MODEL_VERSION = '1.2.0';

type LocalResponder = (prompt: string) => string;

export async function complete(
  component: string,
  prompt: string,
  localResponder: LocalResponder,
  auditPath?: string,
): Promise<ModelReply> {
  const started = Date.now();
  const { text: safePrompt, redactions } = redactPhi(prompt);
  const baseUrl = process.env.QA_LLM_BASE_URL;

  if (baseUrl) {
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: process.env.QA_LLM_MODEL ?? 'default',
          messages: [{ role: 'user', content: safePrompt }],
          temperature: 0,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`hosted model HTTP ${res.status}`);
      const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }>; model?: string };
      const text = body.choices?.[0]?.message?.content ?? '';
      if (!text) throw new Error('hosted model returned empty completion');
      const latencyMs = Date.now() - started;
      writeAudit({ component, model: body.model ?? 'hosted', modelVersion: 'remote', latencyMs, outcome: 'ok', detail: `promptChars=${safePrompt.length} redactions=${redactions.length}` }, auditPath);
      return { text, model: body.model ?? 'hosted', modelVersion: 'remote', source: 'hosted', latencyMs };
    } catch {
      // fall through to local model
      const latencyMs = Date.now() - started;
      writeAudit({ component, model: LOCAL_MODEL, modelVersion: LOCAL_MODEL_VERSION, latencyMs, outcome: 'fallback', detail: 'hosted model unavailable; local fallback used' }, auditPath);
    }
  }

  const text = localResponder(safePrompt);
  const latencyMs = Date.now() - started;
  writeAudit({ component, model: LOCAL_MODEL, modelVersion: LOCAL_MODEL_VERSION, latencyMs, outcome: 'ok', detail: `promptChars=${safePrompt.length} redactions=${redactions.length}` }, auditPath);
  return { text, model: LOCAL_MODEL, modelVersion: LOCAL_MODEL_VERSION, source: 'local', latencyMs };
}
