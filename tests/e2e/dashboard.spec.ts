import { test, expect } from '@playwright/test';
import { assertAllowedHost } from '../../src/ai/guardrails.ts';

test.beforeAll(() => {
  assertAllowedHost('http://127.0.0.1:4173');
});

test('dashboard shows encounter totals from the warehouse', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.getByTestId('total-encounters')).toHaveText('12');
  await expect(page.getByTestId('total-charges')).toHaveText('$98217.99');
  await expect(page.getByTestId('avg-los')).toHaveText('2.5');
});

test('facility table lists every facility with counts', async ({ page }) => {
  await page.goto('/dashboard');
  const rows = page.locator('.facility-row');
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId('facility-table')).toContainText('North Clinic');
  await expect(page.getByTestId('facility-table')).toContainText('East Hospital');
  await expect(page.getByTestId('facility-table')).toContainText('West Center');
});

test('summary API agrees with the rendered dashboard', async ({ page, request }) => {
  const res = await request.get('/api/summary');
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  expect(body.totalEncounters).toBe(12);
  expect(body.totalCharges).toBeCloseTo(98217.99, 2);

  await page.goto('/dashboard');
  await expect(page.getByTestId('total-encounters')).toHaveText(String(body.totalEncounters));
});

test('encounters API filters by facility', async ({ request }) => {
  const res = await request.get('/api/encounters?facility=North%20Clinic');
  expect(res.ok()).toBeTruthy();
  const rows = await res.json();
  expect(rows.length).toBe(5);
  for (const r of rows) expect(r.facility).toBe('North Clinic');
});

test('unknown route returns 404', async ({ request }) => {
  const res = await request.get('/api/nope');
  expect(res.status()).toBe(404);
});
