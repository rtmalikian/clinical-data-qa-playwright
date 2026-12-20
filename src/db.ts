// Thin wrapper over Node's built-in SQLite (node:sqlite) so the harness has
// zero native dependencies. Two databases model an ETL pair: `source`
// (operational extract) and `target` (analytics warehouse).
import { DatabaseSync } from 'node:sqlite';

export type Db = InstanceType<typeof DatabaseSync>;

export function openDb(path: string): Db {
  return new DatabaseSync(path);
}

export interface EncounterRow {
  encounter_id: string;
  patient_ref: string;
  facility: string;
  admit_date: string;
  discharge_date: string;
  primary_dx: string;
  los_days: number;
  total_charge: number;
}

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS encounters (
  encounter_id TEXT PRIMARY KEY,
  patient_ref TEXT NOT NULL,
  facility TEXT NOT NULL,
  admit_date TEXT NOT NULL,
  discharge_date TEXT NOT NULL,
  primary_dx TEXT NOT NULL,
  los_days INTEGER NOT NULL,
  total_charge REAL NOT NULL
);`;

export function seedDb(db: Db, rows: EncounterRow[]): void {
  db.exec(SCHEMA_SQL);
  const stmt = db.prepare(
    `INSERT OR REPLACE INTO encounters
     (encounter_id, patient_ref, facility, admit_date, discharge_date, primary_dx, los_days, total_charge)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const r of rows) {
    stmt.run(r.encounter_id, r.patient_ref, r.facility, r.admit_date, r.discharge_date, r.primary_dx, r.los_days, r.total_charge);
  }
}
