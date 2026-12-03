// Phase 3: all 60 runs (tasks x models x arms x reps from target.json), one at a
// time, each measured as soon as it finishes. Resumable: a run with a
// metrics.json is done and skipped, so after a stop the same command carries on
// from the first unfinished run.
//
// Order (spec "Arms, models, order"): the task x model cells are shuffled with
// a fixed seed, and inside each cell the arms alternate, starting with a seeded
// coin. The order is written to ponytail/phase3/order.json before anything runs.
//
// Re-runs (spec "Edge cases"), each at most once per run:
// - infra failure: no result event, an API error, or a rate-limit/login error;
// - a plugin other than Claude Code's built-ins (and Ponytail in its own arm)
//   loaded into the session.
// A timeout is a failed run and is not re-run. A resource-ceiling stop ends
// the batch (exit 3); that run is set aside and starts again on resume.
// Every attempt is appended to <RUNS>/phase3-log.jsonl.
//
// Usage: node ponytail/scripts/phase3.mjs [--plan-only]
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RUNS, root, runId, target, throttleSelf } from './lib/config.mjs';
import { rng, shuffle } from './lib/seeded.mjs';
import { transcript } from './measure.mjs';

const SEED = 917;
const LOG = path.join(RUNS, 'phase3-log.jsonl');
const EXTS = ['jsonl', 'err', 'resources.csv', 'meta.json', 'diff', 'metrics.json'];

function plan() {
  const rand = rng(SEED);
  const cells = shuffle(target.tasks.flatMap((task) => target.models.map((model) => ({ task, model }))), rand);
  return cells.flatMap(({ task, model }) => {
    const arms = rand() < 0.5 ? target.arms : [...target.arms].reverse();
    return Array.from({ length: target.reps * arms.length }, (_, k) => ({
      task, model, arm: arms[k % arms.length], rep: String(Math.floor(k / arms.length) + 1),
    }));
  });
}

const node = (script, ...args) => execFileSync(process.execPath, [path.join(root, 'scripts', script), ...args], { stdio: 'inherit' });
const file = (id, ext) => path.join(RUNS, `${id}.${ext}`);
const log = (entry) => appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');

// Moves a run's files aside under <id>.<tag><n>.<ext>, n being the first number
// not used yet, so a run stopped twice keeps the evidence of both stops.
function setAside(id, tag) {
  let n = 1;
  while (existsSync(file(id, `${tag}${n}.meta.json`))) n++;
  for (const ext of EXTS) if (existsSync(file(id, ext))) renameSync(file(id, ext), file(id, `${tag}${n}.${ext}`));
}

// Why a finished run must be re-run, or null when it counts as it is.
function rerunReason(id, arm, meta) {
  if (meta.stopReason === 'timeout') return null;
  const lines = existsSync(file(id, 'jsonl')) ? readFileSync(file(id, 'jsonl'), 'utf8').split('\n').filter(Boolean) : [];
  const last = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e?.type === 'result').at(-1);
  if (!last) return `infra: no result event (exit ${meta.exitCode})`;
  if (last.api_error_status) return `infra: API error ${last.api_error_status}`;
  if (last.is_error && /rate.?limit|usage limit|login|auth|credential|overloaded/i.test(String(last.result))) return `infra: ${String(last.result).slice(0, 120)}`;
  const extra = (transcript(file(id, 'jsonl'))?.plugins ?? []).filter((p) => !p.startsWith('cc-plugin-') && !(arm === 'ponytail' && p === 'ponytail'));
  if (extra.length) return `plugin leak: ${extra.join(', ')}`;
  return null;
}

const order = plan();
mkdirSync(path.join(root, 'phase3'), { recursive: true });
writeFileSync(path.join(root, 'phase3', 'order.json'), JSON.stringify({ seed: SEED, runs: order.map((r) => runId(r.task, r.model, r.arm, r.rep)) }, null, 2) + '\n');
if (process.argv.includes('--plan-only')) {
  console.log(order.map((r, i) => `${i + 1}. ${runId(r.task, r.model, r.arm, r.rep)}`).join('\n'));
  process.exit();
}

// measure.mjs (suite, build, Chromium) inherits this; run.mjs throttles itself too.
throttleSelf();
const started = Date.now();
for (const [i, { task, model, arm, rep }] of order.entries()) {
  const id = runId(task, model, arm, rep);
  if (existsSync(file(id, 'metrics.json'))) continue;
  for (let attempt = 1; ; attempt++) {
    // A meta.json without metrics is a run that finished before a stop: only measure it.
    if (!existsSync(file(id, 'meta.json'))) node('run.mjs', task, model, arm, rep);
    const meta = JSON.parse(readFileSync(file(id, 'meta.json'), 'utf8'));
    if (meta.stopReason?.startsWith('resource-ceiling')) {
      log({ id, attempt, status: 'resource-ceiling', reason: meta.stopReason });
      setAside(id, 'ceiling');
      console.error(`${id}: ${meta.stopReason}. Stopped; run the same command to resume.`);
      process.exit(3);
    }
    const reason = rerunReason(id, arm, meta);
    if (reason && attempt === 1) {
      log({ id, attempt, status: 'discarded', reason });
      setAside(id, 'attempt');
      continue;
    }
    node('measure.mjs', id);
    const m = JSON.parse(readFileSync(file(id, 'metrics.json'), 'utf8'));
    log({ id, attempt, status: reason ? 'failed-twice' : 'done', reason, gate: m.gate.pass, seconds: meta.seconds, stopReason: meta.stopReason });
    break;
  }
  const mins = Math.round((Date.now() - started) / 60000);
  console.log(`[${i + 1}/${order.length}] ${id} measured (${mins} min since start)`);
}
console.log('phase 3 runs complete');
