// SQL source-to-target reconciliation: row counts, aggregate checksums, and
// field-level diffs between an operational extract (source) and the
// analytics warehouse (target). All checks run as SQL against both sides so
// the harness scales the same way it would against a real warehouse.
import type { Db } from '../db.ts';

export interface FieldDiff {
  encounter_id: string;
  field: string;
  source: unknown;
  target: unknown;
}

export interface ReconReport {
  sourceCount: number;
  targetCount: number;
  countsMatch: boolean;
  sourceChecksum: string;
  targetChecksum: string;
  checksumsMatch: boolean;
  missingInTarget: string[];
  extraInTarget: string[];
  fieldDiffs: FieldDiff[];
  clean: boolean;
}

const COMPARED_FIELDS = ['patient_ref', 'facility', 'admit_date', 'discharge_date', 'primary_dx', 'los_days', 'total_charge'] as const;

function count(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM encounters').get() as { n: number };
  return row.n;
}

function checksum(db: Db): string {
  // Order-independent aggregate checksum over key + measures.
  const row = db.prepare(
    `SELECT
       COUNT(*) AS n,
       COALESCE(SUM(los_days), 0) AS los_sum,
       COALESCE(SUM(CAST(total_charge * 100 AS INTEGER)), 0) AS charge_cents,
       COALESCE(SUM(LENGTH(encounter_id) + LENGTH(primary_dx)), 0) AS key_len
     FROM encounters`,
  ).get() as { n: number; los_sum: number; charge_cents: number; key_len: number };
  return `${row.n}:${row.los_sum}:${row.charge_cents}:${row.key_len}`;
}

function ids(db: Db): string[] {
  const rows = db.prepare('SELECT encounter_id FROM encounters ORDER BY encounter_id').all() as Array<{ encounter_id: string }>;
  return rows.map((r) => r.encounter_id);
}

export function reconcile(source: Db, target: Db): ReconReport {
  const sourceCount = count(source);
  const targetCount = count(target);
  const sourceChecksum = checksum(source);
  const targetChecksum = checksum(target);

  const sourceIds = new Set(ids(source));
  const targetIds = new Set(ids(target));
  const missingInTarget = [...sourceIds].filter((id) => !targetIds.has(id)).sort();
  const extraInTarget = [...targetIds].filter((id) => !sourceIds.has(id)).sort();

  const fieldDiffs: FieldDiff[] = [];
  const shared = [...sourceIds].filter((id) => targetIds.has(id)).sort();
  const srcStmt = source.prepare('SELECT * FROM encounters WHERE encounter_id = ?');
  const tgtStmt = target.prepare('SELECT * FROM encounters WHERE encounter_id = ?');
  for (const id of shared) {
    const s = srcStmt.get(id) as Record<string, unknown>;
    const t = tgtStmt.get(id) as Record<string, unknown>;
    for (const field of COMPARED_FIELDS) {
      if (String(s[field]) !== String(t[field])) {
        fieldDiffs.push({ encounter_id: id, field, source: s[field], target: t[field] });
      }
    }
  }

  const countsMatch = sourceCount === targetCount;
  const checksumsMatch = sourceChecksum === targetChecksum;
  const clean = countsMatch && checksumsMatch && missingInTarget.length === 0 && extraInTarget.length === 0 && fieldDiffs.length === 0;

  return {
    sourceCount, targetCount, countsMatch,
    sourceChecksum, targetChecksum, checksumsMatch,
    missingInTarget, extraInTarget, fieldDiffs, clean,
  };
}

/** Per-facility aggregate reconciliation (the numbers dashboards display). */
export function reconcileFacilityAggregates(source: Db, target: Db): Array<{ facility: string; sourceEncounters: number; targetEncounters: number; sourceCharges: number; targetCharges: number; match: boolean }> {
  const q = `SELECT facility, COUNT(*) AS n, ROUND(SUM(total_charge), 2) AS charges
             FROM encounters GROUP BY facility ORDER BY facility`;
  const s = source.prepare(q).all() as Array<{ facility: string; n: number; charges: number }>;
  const t = target.prepare(q).all() as Array<{ facility: string; n: number; charges: number }>;
  const tMap = new Map(t.map((r) => [r.facility, r]));
  return s.map((r) => {
    const tr = tMap.get(r.facility);
    return {
      facility: r.facility,
      sourceEncounters: r.n,
      targetEncounters: tr?.n ?? 0,
      sourceCharges: r.charges,
      targetCharges: tr?.charges ?? 0,
      match: tr !== undefined && tr.n === r.n && tr.charges === r.charges,
    };
  });
}
