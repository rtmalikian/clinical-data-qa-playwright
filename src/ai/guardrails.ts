// Guardrails enforced before any AI component sees data or any test runs:
//  1. PHI-pattern redaction on every log line / model input.
//  2. Host allowlist: the harness refuses to run against non-allowlisted
//     hosts, so a stray BASE_URL can never point tests at production.

const PHI_PATTERNS: Array<{ name: string; re: RegExp; replacement: string }> = [
  { name: 'ssn', re: /\b\d{3}-\d{2}-\d{4}\b/g, replacement: '[SSN]' },
  { name: 'mrn', re: /\bMRN[:#]?\s*[A-Z0-9-]{4,}\b/gi, replacement: '[MRN]' },
  { name: 'email', re: /\b[\w.+-]+@[\w-]+\.[\w.]+\b/g, replacement: '[EMAIL]' },
  { name: 'phone', re: /\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, replacement: '[PHONE]' },
  { name: 'dob', re: /\bDOB[:\s]*\d{4}-\d{2}-\d{2}\b/gi, replacement: '[DOB]' },
];

export function redactPhi(text: string): { text: string; redactions: string[] } {
  let out = text;
  const redactions: string[] = [];
  for (const p of PHI_PATTERNS) {
    if (p.re.test(out)) redactions.push(p.name);
    p.re.lastIndex = 0;
    out = out.replace(p.re, p.replacement);
  }
  return { text: out, redactions };
}

export const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export function assertAllowedHost(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Guardrail: unparseable URL refused: ${url}`);
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error(`Guardrail: host "${parsed.hostname}" is not allowlisted; refusing to run tests against it.`);
  }
}

export function isAllowedHost(url: string): boolean {
  try {
    return ALLOWED_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}
