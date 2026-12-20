# clinical-data-qa-playwright

A QA harness for clinical data products — healthcare analytics dashboards and the ETL pipelines that feed them. It combines Playwright UI/API tests against a bundled demo clinical analytics app with SQL source-to-target reconciliation, and weaves AI through the workflow: validated test-case generation, an evidence-citing failure-triage agent, an eval harness with enforced thresholds, PHI guardrails, a human-review loop, and a JSONL audit trail.

The failure mode this targets is the quiet one: the dashboard renders fine, the API returns 200, but the warehouse silently dropped a row or drifted a charge by a cent. UI tests alone never catch that. Reconciliation does.

## Architecture

```
                ┌────────────────────────────────────────────┐
                │            AI components (src/ai)           │
                │                                            │
  schema + UI   │  testGen ──validate──▶ accepted cases      │
  snapshot ────▶│     ▲                (invalid rejected)    │
                │  modelClient: hosted OpenAI-compatible     │
                │  endpoint if QA_LLM_BASE_URL set, else     │
                │  deterministic local model (fallback)      │
                │                                            │
  failures ────▶│  triage: data_drift / ui_regression /      │
  + evidence    │  flake / unknown, evidence cited           │
                │     │                                      │
                │     ▼                                      │
                │  review/verdicts.jsonl (human accept/      │
                │  reject) ──▶ eval metrics                  │
                │                                            │
                │  guardrails: PHI redaction + host          │
                │  allowlist on every input and run          │
                │  audit: JSONL (model, version, latency,    │
                │  outcome) for every AI call                │
                └────────────────────────────────────────────┘
                                ▲          ▲
              ┌─────────────────┘          └─────────────────┐
   ┌──────────┴───────────┐               ┌──────────────────┴────┐
   │ Playwright tests     │               │ SQL reconciliation    │
   │ tests/e2e: dashboard │               │ src/recon: row counts,│
   │ UI + API agreement   │               │ checksums, field diffs│
   │ tests/unit: recon,  │               │ source vs target DBs  │
   │ AI, eval thresholds  │               │ (node:sqlite)         │
   └──────────┬───────────┘               └───────────────────────┘
              │
   ┌──────────┴───────────┐
   │ Demo app (app/)      │
   │ dashboard + JSON API │
   │ over seeded warehouse│
   └──────────────────────┘
```

How the pieces interact:

- **Reconciliation** (`src/recon/reconcile.ts`) runs SQL checks between a source extract and the analytics target: row counts, an order-independent aggregate checksum, missing/extra keys, and field-level diffs on shared keys. Facility-level aggregates reconcile the exact numbers dashboards display.
- **Test generation** (`src/ai/testGen.ts`) asks the model for test cases from the table schema and a UI snapshot. Every proposal is validated against the schema (fields must exist, kinds must be legal, testIds must be real) before it can run. Hallucinated targets are rejected, never executed.
- **Triage** (`src/ai/triage.ts`) classifies each failure as `data_drift`, `ui_regression`, `flake`, or `unknown` from the error text, reconciliation diffs, and retry history — and must cite the evidence lines behind the verdict.
- **Eval harness** (`src/eval/runEval.ts`) scores triage against a 12-case labeled fixture set (accuracy, per-class precision/recall, evidence-citation rate), scores generation acceptance, probes the validator with deliberately invalid proposals, and folds in human-review acceptance. Thresholds are asserted in the test suite, so an AI-quality regression fails CI like any other defect.
- **Human-in-the-loop** (`review/verdicts.jsonl`): reviewers accept or reject triage verdicts; rejected verdicts lower the measured acceptance rate in the eval until classification improves.
- **Guardrails** (`src/ai/guardrails.ts`): PHI-pattern redaction (SSN, MRN, email, phone, DOB) on every model input and audit line, and a host allowlist that refuses to run tests against anything but localhost — a stray `BASE_URL` can never point the suite at production.
- **Model routing** (`src/ai/modelClient.ts`): set `QA_LLM_BASE_URL` (and optionally `QA_LLM_MODEL`) to use any OpenAI-compatible endpoint; on any failure the harness falls back to a deterministic local model. No hosted API is required to run anything here.
- **Audit trail** (`src/ai/audit.ts`): every AI invocation appends a JSONL line with component, model + version, latency, outcome, and redaction count.

## The demo app and seeded discrepancies

`app/server.mjs` serves a small clinical analytics dashboard and JSON API over a seeded warehouse table of 12 synthetic, de-identified encounters. The source/target fixture pair (`fixtures/seedData.ts`) carries four seeded discrepancies the reconciliation suite must catch:

- `ENC-1004` missing from target (dropped row)
- `ENC-1013` present only in target (phantom row)
- `ENC-1007` `total_charge` drifted 13455.90 → 13455.09
- `ENC-1009` `los_days` drifted 6 → 5

## Setup and run

Requires Node ≥ 22.6 (uses the built-in `node:sqlite`).

```bash
npm install
npx playwright install chromium   # or set PLAYWRIGHT_CHROMIUM_PATH
npm test                          # unit + e2e + eval-threshold tests
npm run eval                      # print the full AI eval report
npm run seed                      # print a reconciliation report for the fixtures
npm run serve                     # demo app on http://127.0.0.1:4173
```

To use a hosted model instead of the local fallback:

```bash
QA_LLM_BASE_URL=https://your-endpoint/v1 QA_LLM_MODEL=your-model npm run eval
```

## Measured results

From a local run on 2026-12-20 (Node 24, local model fallback):

- **Test suite: 15/15 passing** — 5 Playwright e2e tests (dashboard totals, facility table, UI/API agreement, facility filter, 404 handling), 4 reconciliation unit tests, 5 AI/guardrail unit tests, 1 eval-threshold test. TypeScript typecheck clean.
- **Reconciliation:** all 4 seeded discrepancies caught (1 missing, 1 phantom, 2 field diffs); checksums diverge on a single-cent charge drift; identical source/target reconciles clean.
- **Triage eval (12 labeled cases): accuracy 1.00** (12/12), per-class precision and recall 1.00 for `data_drift` (support 4), `ui_regression` (4), `flake` (3), and `unknown` (1). Evidence-citation rate 1.00. Threshold: accuracy ≥ 0.80.
- **Generation eval:** 12/12 proposed cases accepted after schema validation (8 recon-field + 4 ui-element); 4/4 deliberately invalid probes (hallucinated field, hallucinated testId, illegal kind, empty target) rejected by the validator.
- **Human review:** 5/6 seeded verdicts accepted (0.83), above the 0.70 threshold. The one rejection (a strict-mode violation first called `ui_regression`, corrected to `flake` by the reviewer) is the kind of correction the loop exists to capture.
- **Eval harness: PASS** on all thresholds.

## Layout

```
app/server.mjs          demo clinical analytics app (dashboard + API)
src/db.ts               node:sqlite wrapper + encounter schema
src/recon/              SQL source-to-target reconciliation
src/ai/                 model routing, test generation, triage,
                        guardrails, audit, human review
src/eval/               eval harness + thresholds
fixtures/               seed data with seeded discrepancies, labeled eval cases
review/verdicts.jsonl   human accept/reject decisions on triage verdicts
tests/e2e/              Playwright UI/API tests
tests/unit/             reconciliation, AI, and eval-threshold tests
scripts/                eval + seed CLIs
```

## Notes

All data is synthetic and de-identified; the PHI guardrails exist so the harness stays safe when pointed at messier real-world logs. The local model is intentionally deterministic — it makes the eval reproducible in CI — while the hosted-model path exercises the same validation, triage, and eval code against a live LLM.
