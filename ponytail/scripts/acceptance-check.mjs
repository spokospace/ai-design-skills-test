// Runs one task's hidden Pest checks against an app folder and prints the result.
// Usage: node ponytail/scripts/acceptance-check.mjs <app dir> <task>
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runAcceptance } from './lib/acceptance.mjs';

const [dir, task] = process.argv.slice(2);
const r = runAcceptance(dir, task, mkdtempSync(path.join(os.tmpdir(), 'ponytail-acc-')));
if (!r) {
  console.log('no Pest checks');
  process.exit();
}
for (const c of r.cases) console.log(c.pass ? 'OK' : 'XX', c.name, c.message);
const passed = r.cases.filter((c) => c.pass).length;
console.log(`${passed}/${r.cases.length} passed${r.crashed ? ' (no report: crashed)' : ''}`);
