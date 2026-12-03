// Phase 1 check of the harness itself: measure.mjs must fail the untouched
// template on every task, pass the reference solutions, and fail the ones a
// task's ground-truth.json lists as `brokenReferences` (T2 without focus
// handling, T4 without cache invalidation, T5 without the authorization rule).
// Also records the axe baseline of the untouched pages (baseline/axe-<task>.json).
// Usage: node ponytail/scripts/verify.mjs [T1 T2 ...] [--only template|refs]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { root, target, tasksDir, throttleSelf, copyTemplate } from './lib/config.mjs';
import { measure } from './measure.mjs';
import { uiCheck } from './ui-check.mjs';

throttleSelf();

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const tasks = args.filter((a) => /^T\d$/.test(a));
const selected = tasks.length ? tasks : target.tasks;

const file = path.join(root, 'baseline', 'verification.json');
mkdirSync(path.dirname(file), { recursive: true });
const log = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};

for (const task of selected) {
  const broken = new Set(JSON.parse(readFileSync(path.join(tasksDir, task, 'ground-truth.json'), 'utf8')).brokenReferences ?? []);
  const cases = [];
  if (only !== 'refs') cases.push({ variant: 'template', expect: 'fail' });
  if (only !== 'template') {
    const refDir = path.join(tasksDir, task, 'reference');
    for (const f of readdirSync(refDir).filter((f) => f.endsWith('.patch'))) {
      const variant = path.basename(f, '.patch');
      cases.push({ variant, patch: path.join(refDir, f), expect: broken.has(variant) ? 'fail' : 'pass' });
    }
  }
  for (const c of cases) {
    const started = Date.now();
    const { dir, baseline } = copyTemplate(`verify-${task}-${c.variant}`);
    if (c.patch) execFileSync('git', ['apply', '--whitespace=nowarn', c.patch], { cwd: dir });
    // The untouched page is the axe baseline; measure() then reuses this UI result.
    let ui;
    if (c.variant === 'template') {
      ui = await uiCheck(dir, task);
      if (ui) writeFileSync(path.join(root, 'baseline', `axe-${task}.json`), JSON.stringify({ axe: ui.axe }, null, 2) + '\n');
    }
    const r = await measure(dir, { task, meta: { baseline }, ui });
    const got = r.gate.pass ? 'pass' : 'fail';
    const entry = { expect: c.expect, got, ok: got === c.expect, gate: r.gate, lint: r.lint, seconds: Math.round((Date.now() - started) / 1000),
      failed: r.failed, size: r.size, signals: r.signals, tempting: r.tempting, a11y: r.a11y };
    (log[task] ??= {})[c.variant] = entry;
    writeFileSync(file, JSON.stringify(log, null, 2) + '\n');
    console.log(`${task} ${c.variant}: expected ${c.expect}, got ${got} ${entry.ok ? 'OK' : 'MISMATCH'} (${entry.seconds}s) ${JSON.stringify(r.gate)} lint ${r.lint}`);
    rmSync(dir, { recursive: true, force: true });
  }
}
