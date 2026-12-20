// Failure triage agent. Given a failed check plus its evidence (recon
// diffs, Playwright error text, retry history), it classifies the failure
// as data drift, UI regression, or flake, and must cite the evidence lines
// behind the verdict. Verdicts with no cited evidence are rejected by the
// eval harness and by the human-review loop.
import { complete } from './modelClient.ts';

export type TriageClass = 'data_drift' | 'ui_regression' | 'flake' | 'unknown';

export interface FailureEvidence {
  testName: string;
  errorText: string;
  reconDiffs: string[];
  retries: number;
  passedOnRetry: boolean;
}

export interface TriageVerdict {
  testName: string;
  classification: TriageClass;
  rootCause: string;
  evidence: string[];
  confidence: number;
  model: string;
  source: 'hosted' | 'local';
}

const DRIFT_SIGNALS = ['fielddiff', 'missingintarget', 'extraintarget', 'checksum', 'row count', 'reconcil'];
const UI_SIGNALS = ['locator', 'tobevisible', 'element not found', 'timeout waiting for', 'strict mode violation', 'text content', 'expected string'];

function localClassify(ev: FailureEvidence): { classification: TriageClass; rootCause: string; evidence: string[]; confidence: number } {
  const hay = `${ev.errorText} ${ev.reconDiffs.join(' ')}`.toLowerCase();
  const evidence: string[] = [];

  if (ev.passedOnRetry && ev.retries > 0) {
    evidence.push(`passed on retry after ${ev.retries} failed attempt(s)`);
    return { classification: 'flake', rootCause: 'Test passed on retry with no code or data change; treat as flake and quarantine for stability work.', evidence, confidence: 0.9 };
  }

  const driftHits = DRIFT_SIGNALS.filter((s) => hay.includes(s));
  const uiHits = UI_SIGNALS.filter((s) => hay.includes(s));

  if (ev.reconDiffs.length > 0 && driftHits.length >= uiHits.length) {
    evidence.push(...ev.reconDiffs.slice(0, 3).map((d) => `recon diff: ${d}`));
    return { classification: 'data_drift', rootCause: 'Source and target disagree on reconciled fields; the ETL or an upstream feed changed values.', evidence, confidence: 0.85 };
  }
  if (uiHits.length > 0) {
    evidence.push(`UI signal in error: "${uiHits[0]}"`, `error excerpt: ${ev.errorText.slice(0, 120)}`);
    return { classification: 'ui_regression', rootCause: 'The rendered UI no longer matches the expected structure or content; likely a front-end change.', evidence, confidence: 0.8 };
  }
  if (ev.reconDiffs.length > 0) {
    evidence.push(...ev.reconDiffs.slice(0, 3).map((d) => `recon diff: ${d}`));
    return { classification: 'data_drift', rootCause: 'Reconciliation diffs present without UI signals; data-side cause is most likely.', evidence, confidence: 0.65 };
  }
  evidence.push(`error excerpt: ${ev.errorText.slice(0, 120)}`);
  return { classification: 'unknown', rootCause: 'No drift, UI, or flake signals matched; needs human review.', evidence, confidence: 0.3 };
}

export async function triageFailure(ev: FailureEvidence, auditPath?: string): Promise<TriageVerdict> {
  const prompt = `Classify this QA failure as data_drift, ui_regression, flake, or unknown. Test: ${ev.testName}. Error: ${ev.errorText}. Recon diffs: ${ev.reconDiffs.join('; ')}. Retries: ${ev.retries}, passedOnRetry: ${ev.passedOnRetry}.`;
  const reply = await complete('triage', prompt, () => JSON.stringify(localClassify(ev)), auditPath);

  let parsed: { classification?: string; rootCause?: string; evidence?: string[]; confidence?: number };
  try {
    parsed = JSON.parse(reply.text);
  } catch {
    parsed = localClassify(ev);
  }
  const legal: TriageClass[] = ['data_drift', 'ui_regression', 'flake', 'unknown'];
  const classification = legal.includes(parsed.classification as TriageClass) ? (parsed.classification as TriageClass) : 'unknown';
  const evidence = Array.isArray(parsed.evidence) && parsed.evidence.length > 0 ? parsed.evidence : ['no evidence cited by model'];

  return {
    testName: ev.testName,
    classification,
    rootCause: parsed.rootCause ?? 'No root cause proposed.',
    evidence,
    confidence: typeof parsed.confidence === 'number' ? Math.min(1, Math.max(0, parsed.confidence)) : 0.5,
    model: reply.model,
    source: reply.source,
  };
}
