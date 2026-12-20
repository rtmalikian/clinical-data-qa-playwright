import type { EncounterRow } from '../src/db.ts';

// Synthetic, de-identified encounter fixtures. The target set carries seeded
// discrepancies the reconciliation suite must catch:
//  - ENC-1004 missing from target (dropped row)
//  - ENC-1007 total_charge altered (field-level drift)
//  - ENC-1009 los_days altered (field-level drift)
//  - ENC-1013 extra row present only in target (phantom row)
export const SOURCE_ROWS: EncounterRow[] = [
  { encounter_id: 'ENC-1001', patient_ref: 'PT-001', facility: 'North Clinic', admit_date: '2026-11-02', discharge_date: '2026-11-05', primary_dx: 'J18.9', los_days: 3, total_charge: 8420.5 },
  { encounter_id: 'ENC-1002', patient_ref: 'PT-002', facility: 'North Clinic', admit_date: '2026-11-03', discharge_date: '2026-11-04', primary_dx: 'I10', los_days: 1, total_charge: 2310.0 },
  { encounter_id: 'ENC-1003', patient_ref: 'PT-003', facility: 'East Hospital', admit_date: '2026-11-04', discharge_date: '2026-11-09', primary_dx: 'E11.65', los_days: 5, total_charge: 15780.25 },
  { encounter_id: 'ENC-1004', patient_ref: 'PT-004', facility: 'East Hospital', admit_date: '2026-11-05', discharge_date: '2026-11-06', primary_dx: 'M54.5', los_days: 1, total_charge: 1985.75 },
  { encounter_id: 'ENC-1005', patient_ref: 'PT-005', facility: 'North Clinic', admit_date: '2026-11-06', discharge_date: '2026-11-10', primary_dx: 'J45.909', los_days: 4, total_charge: 11240.0 },
  { encounter_id: 'ENC-1006', patient_ref: 'PT-006', facility: 'West Center', admit_date: '2026-11-07', discharge_date: '2026-11-08', primary_dx: 'K35.80', los_days: 1, total_charge: 6930.4 },
  { encounter_id: 'ENC-1007', patient_ref: 'PT-007', facility: 'West Center', admit_date: '2026-11-08', discharge_date: '2026-11-12', primary_dx: 'I50.9', los_days: 4, total_charge: 13455.9 },
  { encounter_id: 'ENC-1008', patient_ref: 'PT-008', facility: 'East Hospital', admit_date: '2026-11-09', discharge_date: '2026-11-11', primary_dx: 'N39.0', los_days: 2, total_charge: 4215.6 },
  { encounter_id: 'ENC-1009', patient_ref: 'PT-009', facility: 'North Clinic', admit_date: '2026-11-10', discharge_date: '2026-11-16', primary_dx: 'J44.1', los_days: 6, total_charge: 18920.0 },
  { encounter_id: 'ENC-1010', patient_ref: 'PT-010', facility: 'West Center', admit_date: '2026-11-11', discharge_date: '2026-11-13', primary_dx: 'S72.001A', los_days: 2, total_charge: 9875.35 },
  { encounter_id: 'ENC-1011', patient_ref: 'PT-011', facility: 'East Hospital', admit_date: '2026-11-12', discharge_date: '2026-11-12', primary_dx: 'Z00.00', los_days: 0, total_charge: 640.0 },
  { encounter_id: 'ENC-1012', patient_ref: 'PT-012', facility: 'North Clinic', admit_date: '2026-11-13', discharge_date: '2026-11-15', primary_dx: 'F32.1', los_days: 2, total_charge: 5310.8 },
];

export const TARGET_ROWS: EncounterRow[] = SOURCE_ROWS
  .filter((r) => r.encounter_id !== 'ENC-1004')
  .map((r) => {
    if (r.encounter_id === 'ENC-1007') return { ...r, total_charge: 13455.09 };
    if (r.encounter_id === 'ENC-1009') return { ...r, los_days: 5 };
    return r;
  })
  .concat([
    { encounter_id: 'ENC-1013', patient_ref: 'PT-013', facility: 'West Center', admit_date: '2026-11-14', discharge_date: '2026-11-15', primary_dx: 'R51.9', los_days: 1, total_charge: 1120.0 },
  ]);

export const EXPECTED_DISCREPANCIES = {
  missingInTarget: ['ENC-1004'],
  extraInTarget: ['ENC-1013'],
  fieldDiffs: [
    { encounter_id: 'ENC-1007', field: 'total_charge', source: 13455.9, target: 13455.09 },
    { encounter_id: 'ENC-1009', field: 'los_days', source: 6, target: 5 },
  ],
};
