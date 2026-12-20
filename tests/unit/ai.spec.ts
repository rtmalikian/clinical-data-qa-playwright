import { test, expect } from '@playwright/test';
import { redactPhi, assertAllowedHost, isAllowedHost } from '../../src/ai/guardrails.ts';
import { generateTestCases, validateCase } from '../../src/ai/testGen.ts';
import { triageFailure } from '../../src/ai/triage.ts';
import { DEMO_SCHEMA, DEMO_UI } from '../../src/eval/runEval.ts';

const AUDIT = '/tmp/clinical-qa-test-audit.jsonl';

test('PHI redaction strips SSN, MRN, email, phone, DOB', () => {
  const { text, redactions } = redactPhi('patient 123-45-6789 MRN: ABC1234 jane@example.com 555-123-4567 DOB: 1980-01-01');
  expect(text).not.toContain('123-45-6789');
  expect(text).not.toContain('jane@example.com');
  expect(redactions).toEqual(expect.arrayContaining(['ssn', 'mrn', 'email', 'phone', 'dob']));
});

test('host allowlist refuses non-local hosts', () => {
  expect(isAllowedHost('http://127.0.0.1:4173')).toBe(true);
  expect(isAllowedHost('https://prod.example-hospital.org')).toBe(false);
  expect(() => assertAllowedHost('https://prod.example-hospital.org')).toThrow(/not allowlisted/);
});

test('generated cases all validate against schema and UI snapshot', async () => {
  const result = await generateTestCases(DEMO_SCHEMA, DEMO_UI, AUDIT);
  expect(result.rejected).toHaveLength(0);
  expect(result.accepted.length).toBe(DEMO_SCHEMA.fields.length + DEMO_UI.elements.length);
  for (const c of result.accepted) {
    expect(validateCase(c, DEMO_SCHEMA, DEMO_UI).ok).toBe(true);
  }
});

test('validator rejects hallucinated fields and testIds', () => {
  expect(validateCase({ id: 'x', kind: 'recon-field', target: 'blood_pressure', assertion: 'a', rationale: 'b' }, DEMO_SCHEMA, DEMO_UI).ok).toBe(false);
  expect(validateCase({ id: 'x', kind: 'ui-element', target: 'nonexistent-card', assertion: 'a', rationale: 'b' }, DEMO_SCHEMA, DEMO_UI).ok).toBe(false);
});

test('triage classifies drift, UI regression, and flake with cited evidence', async () => {
  const drift = await triageFailure({ testName: 'recon charges', errorText: 'fieldDiff total_charge', reconDiffs: ['ENC-1007 total_charge source=13455.9 target=13455.09'], retries: 0, passedOnRetry: false }, AUDIT);
  expect(drift.classification).toBe('data_drift');
  expect(drift.evidence.join(' ')).toContain('ENC-1007');

  const ui = await triageFailure({ testName: 'dashboard', errorText: 'locator.toBeVisible element not found', reconDiffs: [], retries: 0, passedOnRetry: false }, AUDIT);
  expect(ui.classification).toBe('ui_regression');

  const flake = await triageFailure({ testName: 'load', errorText: 'timeout', reconDiffs: [], retries: 1, passedOnRetry: true }, AUDIT);
  expect(flake.classification).toBe('flake');
  expect(flake.confidence).toBeGreaterThan(0.8);
});
