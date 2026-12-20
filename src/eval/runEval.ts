// Eval harness: scores triage classification and test-case generation
// against labeled fixtures, folds in human-review acceptance, and enforces
// thresholds. Thresholds are asserted in tests/unit/eval.spec.ts, so a
// regression in AI quality fails CI like any other defect.
import { triageFailure, type TriageClass } from '../ai/triage.ts';
import { generateTestCases, validateCase, type TableSchema, type UiSnapshot } from '../ai/testGen.ts';
import { loadReviews, reviewSummary } from '../ai/review.ts';
import { EVAL_CASES } from '../../fixtures/evalCases.ts';

export interface EvalReport {
  triage: {
    total: number;
    correct: number;
    accuracy: number;
    perClass: Record<string, { precision: number; recall: number; support: number }>;
    evidenceCitedRate: number;
  };
  generation: {
    proposed: number;
    accepted: number;
    acceptanceRate: number;
    invalidProposalsRejected: number;
  };
  review: { total: number; accepted: number; rejected: number; acceptanceRate: number };
  thresholds: { triageAccuracy: number; evidenceCitedRate: number; generationAcceptance: number; reviewAcceptance: number };
  pass: boolean;
}

export const THRESHOLDS = {
  triageAccuracy: 0.8,
  evidenceCitedRate: 1.0,
  generationAcceptance: 0.9,
  reviewAcceptance: 0.7,
};

export const DEMO_SCHEMA: TableSchema = {
  table: 'encounters',
  fields: [
    { name: 'encounter_id', type: 'string' },
    { name: 'patient_ref', type: 'string' },
    { name: 'facility', type: 'string' },
    { name: 'admit_date', type: 'date' },
    { name: 'discharge_date', type: 'date' },
    { name: 'primary_dx', type: 'string' },
    { name: 'los_days', type: 'number' },
    { name: 'total_charge', type: 'number' },
  ],
};

export const DEMO_UI: UiSnapshot = {
  page: '/dashboard',
  elements: [
    { testId: 'total-encounters', kind: 'metric-card', label: 'Total encounters' },
    { testId: 'total-charges', kind: 'metric-card', label: 'Total charges' },
    { testId: 'avg-los', kind: 'metric-card', label: 'Average length of stay' },
    { testId: 'facility-table', kind: 'table', label: 'Encounters by facility' },
  ],
};

export async function runEval(auditPath?: string, reviewPath?: string): Promise<EvalReport> {
  // --- Triage eval ---
  let correct = 0;
  let evidenceCited = 0;
  const classes: TriageClass[] = ['data_drift', 'ui_regression', 'flake', 'unknown'];
  const tp: Record<string, number> = {};
  const fp: Record<string, number> = {};
  const fn: Record<string, number> = {};
  for (const c of classes) { tp[c] = 0; fp[c] = 0; fn[c] = 0; }

  for (const evalCase of EVAL_CASES) {
    const verdict = await triageFailure(evalCase.evidence, auditPath);
    if (verdict.classification === evalCase.expected) {
      correct += 1;
      tp[verdict.classification] += 1;
    } else {
      fp[verdict.classification] += 1;
      fn[evalCase.expected] += 1;
    }
    if (verdict.evidence.length > 0 && verdict.evidence[0] !== 'no evidence cited by model') evidenceCited += 1;
  }

  const perClass: EvalReport['triage']['perClass'] = {};
  for (const c of classes) {
    const support = tp[c] + fn[c];
    perClass[c] = {
      precision: tp[c] + fp[c] === 0 ? 1 : tp[c] / (tp[c] + fp[c]),
      recall: support === 0 ? 1 : tp[c] / support,
      support,
    };
  }

  // --- Generation eval ---
  const gen = await generateTestCases(DEMO_SCHEMA, DEMO_UI, auditPath);
  // Probe the validator with deliberately invalid proposals; all must reject.
  const invalidProbes: unknown[] = [
    { id: 'bad-1', kind: 'recon-field', target: 'nonexistent_field', assertion: 'x', rationale: 'y' },
    { id: 'bad-2', kind: 'ui-element', target: 'no-such-testid', assertion: 'x', rationale: 'y' },
    { id: 'bad-3', kind: 'delete-table', target: 'encounters', assertion: 'x', rationale: 'y' },
    { id: 'bad-4', kind: 'api-field', target: '', assertion: 'x', rationale: 'y' },
  ];
  const invalidRejected = invalidProbes.filter((p) => !validateCase(p, DEMO_SCHEMA, DEMO_UI).ok).length;

  const review = reviewSummary(loadReviews(reviewPath));

  const triageAccuracy = correct / EVAL_CASES.length;
  const evidenceCitedRate = evidenceCited / EVAL_CASES.length;
  const generationAcceptance = gen.accepted.length / Math.max(1, gen.accepted.length + gen.rejected.length);

  const pass =
    triageAccuracy >= THRESHOLDS.triageAccuracy &&
    evidenceCitedRate >= THRESHOLDS.evidenceCitedRate &&
    generationAcceptance >= THRESHOLDS.generationAcceptance &&
    review.acceptanceRate >= THRESHOLDS.reviewAcceptance &&
    invalidRejected === invalidProbes.length;

  return {
    triage: { total: EVAL_CASES.length, correct, accuracy: triageAccuracy, perClass, evidenceCitedRate },
    generation: { proposed: gen.accepted.length + gen.rejected.length, accepted: gen.accepted.length, acceptanceRate: generationAcceptance, invalidProposalsRejected: invalidRejected },
    review,
    thresholds: THRESHOLDS,
    pass,
  };
}
