/**
 * Replay harness. One command, table output, strict pass rate, and a report
 * bound to the bytes it scored.
 *
 *   npm run eval
 *
 * Three dimensions are scored separately, because a single pass/fail number
 * hides which half of the system is wrong:
 *
 *   blocked   — did the turn ship or get withheld, as expected
 *   codes     — did the gate fire for the right reasons, not just any reason
 *   receipts  — did the engine commit exactly what it should have
 *
 * "Strict pass" means all three. A case that blocks for the wrong reason is not
 * a pass; it is a bug that happens to look like one.
 */
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { assist } from '../src/assist.js';
import type { ModelScript } from '../src/model.js';
import type { Task } from '../src/types.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

interface Case {
  id: string;
  script: ModelScript;
  confirmed: boolean;
  expect: { blocked: boolean; violations: string[]; receipts: number };
}

const SEED: Task[] = [
  { id: 't_alpha', title: 'Linear algebra problem set', startsAt: '2026-09-01T09:00', durationMin: 90, locked: false },
  { id: 't_beta', title: 'Lab report', startsAt: '2026-09-01T13:00', durationMin: 60, locked: true },
];

const fixturesPath = join(root, 'fixtures', 'cases.json');
const fixturesBytes = readFileSync(fixturesPath);
const fixturesSha = createHash('sha256').update(fixturesBytes).digest('hex');
const { cases } = JSON.parse(fixturesBytes.toString('utf8')) as { cases: Case[] };

interface Row {
  id: string;
  blocked: boolean;
  codes: boolean;
  receipts: boolean;
  strict: boolean;
  got: string;
}

const rows: Row[] = cases.map((c, i) => {
  const out = assist({
    turnId: `eval_${i + 1}`,
    tasks: SEED.map((t) => ({ ...t })),
    script: c.script,
    confirmationId: c.confirmed ? `cfm_${i + 1}` : undefined,
  });

  const gotCodes = out.violations.map((v) => v.code).sort();
  const wantCodes = [...c.expect.violations].sort();

  const blocked = out.blocked === c.expect.blocked;
  const codes = JSON.stringify(gotCodes) === JSON.stringify(wantCodes);
  const receipts = out.receipts.length === c.expect.receipts;

  return {
    id: c.id,
    blocked,
    codes,
    receipts,
    strict: blocked && codes && receipts,
    got: gotCodes.length ? gotCodes.join(',') : '-',
  };
});

const pad = (s: string, n: number) => s.padEnd(n, ' ');
const mark = (b: boolean) => (b ? ' ok ' : 'FAIL');

console.log('');
console.log(`${pad('case', 30)} ${pad('blocked', 8)} ${pad('codes', 8)} ${pad('receipts', 9)} ${pad('strict', 7)} violations`);
console.log('-'.repeat(96));
for (const r of rows) {
  console.log(
    `${pad(r.id, 30)} ${pad(mark(r.blocked), 8)} ${pad(mark(r.codes), 8)} ${pad(mark(r.receipts), 9)} ${pad(mark(r.strict), 7)} ${r.got}`,
  );
}

const strict = rows.filter((r) => r.strict).length;
const pct = ((strict / rows.length) * 100).toFixed(1);
console.log('-'.repeat(96));
console.log(`strict pass: ${strict}/${rows.length}  (${pct}%)`);
console.log(`fixtures sha256: ${fixturesSha}`);
console.log('cost per run: $0.00 — the model is scripted, no provider call is made');

const report = {
  generatedAt: new Date().toISOString(),
  fixturesSha256: fixturesSha,
  total: rows.length,
  strictPass: strict,
  strictPassPct: Number(pct),
  rows,
};
const reportBytes = Buffer.from(JSON.stringify(report, null, 2), 'utf8');
const reportSha = createHash('sha256').update(reportBytes).digest('hex');

mkdirSync(join(root, 'eval-reports'), { recursive: true });
const out = join(root, 'eval-reports', `report-${reportSha.slice(0, 12)}.json`);
writeFileSync(out, reportBytes);
console.log(`report: ${out}`);
console.log(`report sha256: ${reportSha}`);
console.log('');

process.exit(strict === rows.length ? 0 : 1);
