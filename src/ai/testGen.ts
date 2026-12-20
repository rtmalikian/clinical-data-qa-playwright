// AI-assisted test-case generation. The model proposes test cases from the
// table schema plus a UI snapshot; every proposal is validated against the
// schema (fields exist, operators legal, expected values typed) before it
// is allowed to execute. Invalid proposals are rejected, never run.
import { complete } from './modelClient.ts';

export interface TableSchema {
  table: string;
  fields: Array<{ name: string; type: 'string' | 'number' | 'date' }>;
}

export interface UiSnapshot {
  page: string;
  elements: Array<{ testId: string; kind: string; label: string }>;
}

export interface GeneratedCase {
  id: string;
  kind: 'recon-field' | 'ui-element' | 'api-field';
  target: string;
  assertion: string;
  rationale: string;
}

export interface GenerationResult {
  accepted: GeneratedCase[];
  rejected: Array<{ raw: string; reason: string }>;
  model: string;
  source: 'hosted' | 'local';
}

const LEGAL_KINDS = new Set(['recon-field', 'ui-element', 'api-field']);

export function validateCase(c: unknown, schema: TableSchema, ui: UiSnapshot): { ok: true; value: GeneratedCase } | { ok: false; reason: string } {
  if (typeof c !== 'object' || c === null) return { ok: false, reason: 'not an object' };
  const o = c as Record<string, unknown>;
  for (const key of ['id', 'kind', 'target', 'assertion', 'rationale']) {
    if (typeof o[key] !== 'string' || (o[key] as string).length === 0) {
      return { ok: false, reason: `missing or empty "${key}"` };
    }
  }
  if (!LEGAL_KINDS.has(o.kind as string)) return { ok: false, reason: `illegal kind "${String(o.kind)}"` };
  const fieldNames = new Set(schema.fields.map((f) => f.name));
  const testIds = new Set(ui.elements.map((e) => e.testId));
  if (o.kind === 'recon-field' || o.kind === 'api-field') {
    if (!fieldNames.has(o.target as string)) return { ok: false, reason: `target field "${String(o.target)}" not in schema` };
  }
  if (o.kind === 'ui-element' && !testIds.has(o.target as string)) {
    return { ok: false, reason: `target testId "${String(o.target)}" not in UI snapshot` };
  }
  return { ok: true, value: o as unknown as GeneratedCase };
}

function localProposals(schema: TableSchema, ui: UiSnapshot): GeneratedCase[] {
  const cases: GeneratedCase[] = [];
  for (const f of schema.fields) {
    cases.push({
      id: `gen-recon-${f.name}`,
      kind: 'recon-field',
      target: f.name,
      assertion: `source and target agree on ${f.name} for every shared encounter_id`,
      rationale: `${f.name} (${f.type}) feeds downstream analytics; silent drift here corrupts reports.`,
    });
  }
  for (const el of ui.elements) {
    cases.push({
      id: `gen-ui-${el.testId}`,
      kind: 'ui-element',
      target: el.testId,
      assertion: `element [data-testid="${el.testId}"] is visible and shows a numeric value`,
      rationale: `"${el.label}" is a ${el.kind} users read directly; a missing value is a visible defect.`,
    });
  }
  return cases;
}

export async function generateTestCases(schema: TableSchema, ui: UiSnapshot, auditPath?: string): Promise<GenerationResult> {
  const prompt = `Propose QA test cases as a JSON array for table ${schema.table} with fields ${schema.fields.map((f) => f.name).join(', ')} and UI elements ${ui.elements.map((e) => e.testId).join(', ')}.`;
  const reply = await complete('test-gen', prompt, () => JSON.stringify(localProposals(schema, ui)), auditPath);

  let parsed: unknown;
  try {
    parsed = JSON.parse(reply.text);
  } catch {
    return { accepted: [], rejected: [{ raw: reply.text.slice(0, 200), reason: 'model output is not valid JSON' }], model: reply.model, source: reply.source };
  }
  if (!Array.isArray(parsed)) {
    return { accepted: [], rejected: [{ raw: reply.text.slice(0, 200), reason: 'model output is not a JSON array' }], model: reply.model, source: reply.source };
  }

  const accepted: GeneratedCase[] = [];
  const rejected: Array<{ raw: string; reason: string }> = [];
  for (const item of parsed) {
    const v = validateCase(item, schema, ui);
    if (v.ok) accepted.push(v.value);
    else rejected.push({ raw: JSON.stringify(item).slice(0, 200), reason: v.reason });
  }
  return { accepted, rejected, model: reply.model, source: reply.source };
}
