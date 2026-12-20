import type { FailureEvidence, TriageClass } from '../src/ai/triage.ts';

// Labeled failure set for the triage eval. Each case carries the ground
// truth class a human reviewer assigned; the eval harness scores the
// triage agent against these labels.
export interface EvalCase {
  id: string;
  evidence: FailureEvidence;
  expected: TriageClass;
}

export const EVAL_CASES: EvalCase[] = [
  { id: 'eval-01', expected: 'data_drift', evidence: { testName: 'recon: total_charge matches', errorText: 'fieldDiff on ENC-1007 total_charge: source 13455.9 target 13455.09', reconDiffs: ['ENC-1007 total_charge source=13455.9 target=13455.09'], retries: 0, passedOnRetry: false } },
  { id: 'eval-02', expected: 'data_drift', evidence: { testName: 'recon: row counts equal', errorText: 'row count mismatch source=12 target=12 checksum differs', reconDiffs: ['missingInTarget ENC-1004', 'extraInTarget ENC-1013'], retries: 0, passedOnRetry: false } },
  { id: 'eval-03', expected: 'data_drift', evidence: { testName: 'recon: los_days matches', errorText: 'reconciliation fieldDiff los_days', reconDiffs: ['ENC-1009 los_days source=6 target=5'], retries: 1, passedOnRetry: false } },
  { id: 'eval-04', expected: 'ui_regression', evidence: { testName: 'dashboard shows total encounters', errorText: 'locator.toBeVisible failed: element not found [data-testid=total-encounters]', reconDiffs: [], retries: 0, passedOnRetry: false } },
  { id: 'eval-05', expected: 'ui_regression', evidence: { testName: 'facility table renders', errorText: 'timeout waiting for locator .facility-row to be visible', reconDiffs: [], retries: 0, passedOnRetry: false } },
  { id: 'eval-06', expected: 'ui_regression', evidence: { testName: 'charges card text', errorText: 'expected string "$103,384.75" received text content "$0.00"', reconDiffs: [], retries: 0, passedOnRetry: false } },
  { id: 'eval-07', expected: 'flake', evidence: { testName: 'dashboard loads', errorText: 'navigation timeout', reconDiffs: [], retries: 1, passedOnRetry: true } },
  { id: 'eval-08', expected: 'flake', evidence: { testName: 'api encounters 200', errorText: 'socket hang up', reconDiffs: [], retries: 2, passedOnRetry: true } },
  { id: 'eval-09', expected: 'flake', evidence: { testName: 'facility filter', errorText: 'strict mode violation: locator resolved to 2 elements', reconDiffs: [], retries: 1, passedOnRetry: true } },
  { id: 'eval-10', expected: 'data_drift', evidence: { testName: 'recon: checksums equal', errorText: 'checksum mismatch 12:31:10338475:84 vs 12:30:10338394:84', reconDiffs: ['checksum source=12:31 target=12:30'], retries: 0, passedOnRetry: false } },
  { id: 'eval-11', expected: 'ui_regression', evidence: { testName: 'avg LOS card', errorText: 'locator [data-testid=avg-los] text content mismatch', reconDiffs: [], retries: 0, passedOnRetry: false } },
  { id: 'eval-12', expected: 'unknown', evidence: { testName: 'export button', errorText: 'unexpected 500 from /api/export', reconDiffs: [], retries: 0, passedOnRetry: false } },
];
