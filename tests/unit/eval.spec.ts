import { test, expect } from '@playwright/test';
import { runEval, THRESHOLDS } from '../../src/eval/runEval.ts';

test('AI eval harness meets every quality threshold', async () => {
  const report = await runEval('/tmp/clinical-qa-eval-audit.jsonl');
  expect(report.triage.accuracy).toBeGreaterThanOrEqual(THRESHOLDS.triageAccuracy);
  expect(report.triage.evidenceCitedRate).toBeGreaterThanOrEqual(THRESHOLDS.evidenceCitedRate);
  expect(report.generation.acceptanceRate).toBeGreaterThanOrEqual(THRESHOLDS.generationAcceptance);
  expect(report.generation.invalidProposalsRejected).toBe(4);
  expect(report.review.acceptanceRate).toBeGreaterThanOrEqual(THRESHOLDS.reviewAcceptance);
  expect(report.pass).toBe(true);
});
