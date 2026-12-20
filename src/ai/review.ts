// Human-in-the-loop review. Reviewers accept or reject triage verdicts in
// review/verdicts.jsonl; those decisions feed the eval metrics, so a
// rejected verdict lowers the measured precision of the triage agent until
// the underlying classification improves.
import { readFileSync, existsSync } from 'node:fs';
import type { TriageClass } from './triage.ts';

export interface ReviewRecord {
  testName: string;
  verdict: TriageClass;
  decision: 'accepted' | 'rejected';
  correctedClass?: TriageClass;
  reviewer: string;
  ts: string;
}

export function loadReviews(path = 'review/verdicts.jsonl'): ReviewRecord[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.trim().length > 0)
    .map((l) => JSON.parse(l) as ReviewRecord);
}

export function reviewSummary(reviews: ReviewRecord[]): { total: number; accepted: number; rejected: number; acceptanceRate: number } {
  const accepted = reviews.filter((r) => r.decision === 'accepted').length;
  const rejected = reviews.length - accepted;
  return {
    total: reviews.length,
    accepted,
    rejected,
    acceptanceRate: reviews.length === 0 ? 1 : accepted / reviews.length,
  };
}
