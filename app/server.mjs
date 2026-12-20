// Bundled demo clinical analytics app: a tiny HTTP server exposing a
// dashboard page and JSON APIs over the seeded target (warehouse) data.
// Playwright tests exercise this exactly as they would a real product.
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TARGET_ROWS = [
  ['ENC-1001', 'PT-001', 'North Clinic', '2026-11-02', '2026-11-05', 'J18.9', 3, 8420.5],
  ['ENC-1002', 'PT-002', 'North Clinic', '2026-11-03', '2026-11-04', 'I10', 1, 2310.0],
  ['ENC-1003', 'PT-003', 'East Hospital', '2026-11-04', '2026-11-09', 'E11.65', 5, 15780.25],
  ['ENC-1005', 'PT-005', 'North Clinic', '2026-11-06', '2026-11-10', 'J45.909', 4, 11240.0],
  ['ENC-1006', 'PT-006', 'West Center', '2026-11-07', '2026-11-08', 'K35.80', 1, 6930.4],
  ['ENC-1007', 'PT-007', 'West Center', '2026-11-08', '2026-11-12', 'I50.9', 4, 13455.09],
  ['ENC-1008', 'PT-008', 'East Hospital', '2026-11-09', '2026-11-11', 'N39.0', 2, 4215.6],
  ['ENC-1009', 'PT-009', 'North Clinic', '2026-11-10', '2026-11-16', 'J44.1', 5, 18920.0],
  ['ENC-1010', 'PT-010', 'West Center', '2026-11-11', '2026-11-13', 'S72.001A', 2, 9875.35],
  ['ENC-1011', 'PT-011', 'East Hospital', '2026-11-12', '2026-11-12', 'Z00.00', 0, 640.0],
  ['ENC-1012', 'PT-012', 'North Clinic', '2026-11-13', '2026-11-15', 'F32.1', 2, 5310.8],
  ['ENC-1013', 'PT-013', 'West Center', '2026-11-14', '2026-11-15', 'R51.9', 1, 1120.0],
];

const dir = mkdtempSync(join(tmpdir(), 'clinical-qa-'));
const db = new DatabaseSync(join(dir, 'target.db'));
db.exec(`CREATE TABLE encounters (
  encounter_id TEXT PRIMARY KEY, patient_ref TEXT, facility TEXT,
  admit_date TEXT, discharge_date TEXT, primary_dx TEXT,
  los_days INTEGER, total_charge REAL)`);
const ins = db.prepare('INSERT INTO encounters VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
for (const r of TARGET_ROWS) ins.run(...r);

function summary() {
  const row = db.prepare('SELECT COUNT(*) AS n, ROUND(SUM(total_charge),2) AS charges, ROUND(AVG(los_days),2) AS avg_los FROM encounters').get();
  const facilities = db.prepare('SELECT facility, COUNT(*) AS n, ROUND(SUM(total_charge),2) AS charges FROM encounters GROUP BY facility ORDER BY facility').all();
  return { totalEncounters: row.n, totalCharges: row.charges, avgLos: row.avg_los, facilities };
}

function dashboardHtml() {
  const s = summary();
  const rows = s.facilities.map((f) => `<tr class="facility-row"><td>${f.facility}</td><td>${f.n}</td><td>$${f.charges.toFixed(2)}</td></tr>`).join('');
  return `<!doctype html><html><head><title>Clinical Analytics Dashboard</title></head><body>
<h1>Clinical Analytics Dashboard</h1>
<section>
  <div data-testid="total-encounters">${s.totalEncounters}</div>
  <div data-testid="total-charges">$${s.totalCharges.toFixed(2)}</div>
  <div data-testid="avg-los">${s.avgLos}</div>
</section>
<table data-testid="facility-table"><thead><tr><th>Facility</th><th>Encounters</th><th>Charges</th></tr></thead><tbody>${rows}</tbody></table>
</body></html>`;
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok' }));
  } else if (url.pathname === '/api/summary') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(summary()));
  } else if (url.pathname === '/api/encounters') {
    const facility = url.searchParams.get('facility');
    const rows = facility
      ? db.prepare('SELECT * FROM encounters WHERE facility = ? ORDER BY encounter_id').all(facility)
      : db.prepare('SELECT * FROM encounters ORDER BY encounter_id').all();
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(rows));
  } else if (url.pathname === '/dashboard' || url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(dashboardHtml());
  } else {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
  }
});

const port = Number(process.env.PORT ?? 4173);
server.listen(port, '127.0.0.1', () => console.log(`demo app listening on http://127.0.0.1:${port}`));
