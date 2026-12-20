import { test, expect } from '@playwright/test';
import { openDb, seedDb } from '../../src/db.ts';
import { reconcile, reconcileFacilityAggregates } from '../../src/recon/reconcile.ts';
import { SOURCE_ROWS, TARGET_ROWS, EXPECTED_DISCREPANCIES } from '../../fixtures/seedData.ts';

function seededPair() {
  const source = openDb(':memory:');
  const target = openDb(':memory:');
  seedDb(source, SOURCE_ROWS);
  seedDb(target, TARGET_ROWS);
  return { source, target };
}

test('reconciliation catches every seeded discrepancy', () => {
  const { source, target } = seededPair();
  const report = reconcile(source, target);
  expect(report.clean).toBe(false);
  expect(report.missingInTarget).toEqual(EXPECTED_DISCREPANCIES.missingInTarget);
  expect(report.extraInTarget).toEqual(EXPECTED_DISCREPANCIES.extraInTarget);
  expect(report.fieldDiffs).toHaveLength(2);
  for (const expected of EXPECTED_DISCREPANCIES.fieldDiffs) {
    const found = report.fieldDiffs.find((d) => d.encounter_id === expected.encounter_id && d.field === expected.field);
    expect(found, `diff for ${expected.encounter_id}.${expected.field}`).toBeTruthy();
    expect(Number(found!.source)).toBeCloseTo(Number(expected.source), 2);
    expect(Number(found!.target)).toBeCloseTo(Number(expected.target), 2);
  }
});

test('identical source and target reconcile clean', () => {
  const source = openDb(':memory:');
  const target = openDb(':memory:');
  seedDb(source, SOURCE_ROWS);
  seedDb(target, SOURCE_ROWS);
  const report = reconcile(source, target);
  expect(report.clean).toBe(true);
  expect(report.countsMatch).toBe(true);
  expect(report.checksumsMatch).toBe(true);
  expect(report.fieldDiffs).toHaveLength(0);
});

test('checksums diverge when a single charge drifts by one cent', () => {
  const source = openDb(':memory:');
  const target = openDb(':memory:');
  seedDb(source, SOURCE_ROWS);
  seedDb(target, SOURCE_ROWS.map((r) => (r.encounter_id === 'ENC-1001' ? { ...r, total_charge: r.total_charge + 0.01 } : r)));
  const report = reconcile(source, target);
  expect(report.checksumsMatch).toBe(false);
  expect(report.fieldDiffs).toHaveLength(1);
});

test('facility aggregates flag the facilities touched by drift', () => {
  const { source, target } = seededPair();
  const agg = reconcileFacilityAggregates(source, target);
  const byFacility = new Map(agg.map((a) => [a.facility, a]));
  expect(byFacility.get('East Hospital')!.match).toBe(false); // ENC-1004 dropped
  expect(byFacility.get('West Center')!.match).toBe(false); // ENC-1007 charge + ENC-1013 phantom
  expect(byFacility.get('North Clinic')!.match).toBe(true); // ENC-1009 los drift does not move count/charges
});
