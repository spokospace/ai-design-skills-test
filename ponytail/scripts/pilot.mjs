// Phase 2 pilot: T1 x Opus 5.5 and T2 x Sonnet 5.5, both arms, one repetition
// each (4 runs, not counted in the full phase), run one at a time, then
// measured. Writes ponytail/pilot/summary.json and prints a table plus the
// estimate for the full phase (models x tasks x arms x reps from target.json).
// Usage: node ponytail/scripts/pilot.mjs [--measure-only]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RUNS, limits, root, runId, target } from './lib/config.mjs';
import { transcript } from './measure.mjs';

// Arms alternate inside each cell.
const PLAN = [
  ['T1', 'claude-opus-5-5', 'none'],
  ['T1', 'claude-opus-5-5', 'ponytail'],
  ['T2', 'claude-sonnet-5-5', 'ponytail'],
  ['T2', 'claude-sonnet-5-5', 'none'],
];
const REP = 'pilot';
const node = (script, ...args) => execFileSync(process.execPath, [path.join(root, 'scripts', script), ...args], { stdio: 'inherit' });
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

if (!process.argv.includes('--measure-only')) {
  for (const [task, model, arm] of PLAN) node('run.mjs', task, model, arm, REP);
}

const rows = [];
for (const [task, model, arm] of PLAN) {
  const id = runId(task, model, arm, REP);
  const metricsFile = path.join(RUNS, `${id}.metrics.json`);
  if (!existsSync(metricsFile)) node('measure.mjs', id);
  const m = readJson(metricsFile);
  // Refresh the stored transcript summary, so a parser change reaches metrics.json without re-measuring.
  m.transcript = transcript(path.join(RUNS, `${id}.jsonl`));
  writeFileSync(metricsFile, JSON.stringify(m, null, 2) + '\n');
  const t = m.transcript;
  const meta = readJson(path.join(RUNS, `${id}.meta.json`));
  rows.push({
    id, task, model, arm,
    seconds: meta.seconds, stopReason: meta.stopReason, peakTreeMb: meta.peakTreeMb, ledgerWritten: meta.ledgerWritten,
    gate: m.gate, lint: m.lint, failed: m.failed,
    linesAdded: m.size.linesAdded, linesRemoved: m.size.linesRemoved, newFiles: m.size.newFiles, newPackages: m.newPackages,
    signals: m.signals, tempting: m.tempting.hit, a11y: m.a11y,
    turns: t?.turns, costUsd: t?.costUsd, outputTokens: t?.outputTokens, cacheReadTokens: t?.cacheReadTokens, toolCalls: t?.toolCalls,
    plugins: t?.plugins, ponytailCommands: t?.ponytailCommands, ponytailInText: t?.ponytailInText, hookEvents: t?.hookEvents,
  });
}

// Estimate for the full phase: mean cost and wall time per model from the pilot.
const round1 = (n) => Math.round(n * 10) / 10;
const mean = (model, key) => {
  const r = rows.filter((x) => x.model === model && typeof x[key] === 'number');
  return r.length ? r.reduce((s, x) => s + x[key], 0) / r.length : null;
};
const runsPerModel = target.tasks.length * target.arms.length * target.reps;
const estimate = {};
for (const model of target.models) {
  const cost = mean(model, 'costUsd');
  const secs = mean(model, 'seconds');
  estimate[model] = { runs: runsPerModel, meanCostUsd: cost, meanSeconds: secs, costUsd: cost && Math.round(cost * runsPerModel * 100) / 100, agentHours: secs && round1((secs * runsPerModel) / 3600) };
}
const totalRuns = runsPerModel * target.models.length;
estimate.total = {
  runs: totalRuns,
  costUsd: Object.values(estimate).reduce((s, e) => s + (e.costUsd ?? 0), 0),
  agentHours: round1(Object.values(estimate).reduce((s, e) => s + (e.agentHours ?? 0), 0)),
  measureHours: round1((totalRuns * limits.measureMinutesPerRun) / 60),
};

mkdirSync(path.join(root, 'pilot'), { recursive: true });
writeFileSync(path.join(root, 'pilot', 'summary.json'), JSON.stringify({ rows, estimate }, null, 2) + '\n');
console.table(rows.map((r) => ({ id: r.id, gate: r.gate.pass ? 'pass' : 'FAIL', lint: r.lint === null ? '-' : r.lint ? 'ok' : 'style', s: r.seconds, '$': r.costUsd, turns: r.turns, '+': r.linesAdded, '-': r.linesRemoved, ponytail: r.plugins?.includes('ponytail') ? 'loaded' : '-', hook: r.hookEvents?.length ? 'yes' : '-', ledger: r.ledgerWritten ? 'yes' : '-', 'in text': r.ponytailInText })));
console.log(JSON.stringify(estimate, null, 2));
