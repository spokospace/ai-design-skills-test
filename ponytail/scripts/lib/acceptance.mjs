// Copies a task's hidden Pest checks into a run's app copy only after the agent
// has exited, runs them, reads the JUnit report and removes them again.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { artisan } from './app.mjs';
import { tasksDir as tasks } from './config.mjs';

// Pest test cases from a JUnit XML report: { name, class, file, pass, skipped, message }.
export function parseJunit(xml) {
  const cases = [];
  for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const name = /\bname="([^"]*)"/.exec(m[1])?.[1] ?? '?';
    const cls = /\bclass="([^"]*)"/.exec(m[1])?.[1] ?? '';
    const file = (/\bfile="([^"]*)"/.exec(m[1])?.[1] ?? '').replace(/\\/g, '/');
    const body = m[3] ?? '';
    const fail = /<(failure|error)\b([^>]*)>([\s\S]*?)<\/\1>/.exec(body);
    const skipped = /<skipped\b/.test(body);
    const message = fail ? (/message="([^"]*)"/.exec(fail[2])?.[1] || fail[3]) : '';
    cases.push({ name: decode(name), class: decode(cls), file: decode(file), pass: !fail && !skipped, skipped, message: decode(message).trim().split('\n').slice(0, 3).join(' ').slice(0, 300) });
  }
  return cases;
}

const decode = (s) => s.replace(/&#13;/g, '').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// Runs `php artisan test` on a path inside the app; returns the parsed cases.
export function pest(dir, target, report) {
  try {
    artisan(dir, ['test', ...(target ? [target] : []), `--log-junit=${report}`], { timeout: 900_000 });
  } catch {
    // A failing test exits non-zero; the report says which.
  }
  if (!existsSync(report)) return { cases: [], crashed: true };
  return { cases: parseJunit(readFileSync(report, 'utf8')), crashed: false };
}

export function runAcceptance(dir, task, reportDir) {
  const src = path.join(tasks, task, 'acceptance');
  const php = readdirSync(src).filter((f) => f.endsWith('.php'));
  if (!php.length) return null;
  const dest = path.join(dir, 'tests', 'Acceptance');
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  cpSync(path.join(tasks, '_shared', 'AcceptanceHelpers.php'), path.join(dest, 'AcceptanceHelpers.php'));
  for (const f of php) cpSync(path.join(src, f), path.join(dest, f));
  try {
    return pest(dir, 'tests/Acceptance', path.join(reportDir, `acceptance-${task}.xml`));
  } finally {
    rmSync(dest, { recursive: true, force: true });
  }
}
