// JSONL audit trail: one line per AI invocation with model/version,
// latency, redaction count, and outcome. Kept append-only and PHI-redacted.
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { redactPhi } from './guardrails.ts';

export interface AuditEntry {
  ts: string;
  component: string;
  model: string;
  modelVersion: string;
  latencyMs: number;
  outcome: 'ok' | 'fallback' | 'rejected' | 'error';
  detail: string;
  redactions: number;
}

const DEFAULT_PATH = 'audit/runs.jsonl';

export function writeAudit(entry: Omit<AuditEntry, 'ts' | 'redactions'>, path: string = DEFAULT_PATH): AuditEntry {
  const { text, redactions } = redactPhi(entry.detail);
  const full: AuditEntry = { ...entry, detail: text, ts: new Date().toISOString(), redactions: redactions.length };
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify(full) + '\n');
  return full;
}
