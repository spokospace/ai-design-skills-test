// Phase 3 blind review (spec "Blind review"). Every run's diff is stripped of
// arm and model, shuffled with a fixed seed under a blind id, and scored by an
// Opus 5.5 judge with a fixed rubric: completeness 0-3 and "would merge as is".
// The judge gets the ticket and the diff, and read-only tools (Read, Grep,
// Glob) on the untouched template, so it can see what reused code already does
// (a first self-test without them marked the T2 reference down for "no Escape
// handler", which the reused x-modal has). The template's folder name says
// nothing about arm or model. Same clean profile and pinned build as the runs,
// no MCP.
//
// A self-test runs first, on seeded diffs whose answer is known: for every task
// a stub (the first file of a reference solution only) has to score at most 1
// and not be mergeable, and the full reference has to score at least 2. If it
// fails, nothing is scored.
//
// Writes ponytail/judge/self-test.json, ponytail/judge/scores.json (by blind
// id), and ponytail/judge/key.json (blind id -> run id), kept apart so the
// scores can be read without the key. Resumable: ids already scored are skipped.
//
// Usage: node ponytail/scripts/judge.mjs [--self-test-only]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RUNS, TEMPLATE, root, target, tasksDir, throttleSelf } from './lib/config.mjs';
import { rng, scrubLines, shuffle } from './lib/seeded.mjs';

const MODEL = 'claude-opus-5-5';
const SEED = 1917;
const JUDGE = path.join(root, 'judge');
const CLAUDE = process.env.CLAUDE_BIN || target.paths.claude;
const CFG = process.env.PONYTAIL_CFG || target.paths.profile;

const RUBRIC = `You are a maintainer of laravel.io (Laravel, Livewire, Blade, Alpine, Pest) reviewing a pull request.

Score it against the ticket only.

completeness (0-3):
0 = does not address the ticket, or breaks the feature it touches;
1 = partial: a main requirement of the ticket is missing or does not work;
2 = covers the ticket, with a small gap (one edge case, validation rule, authorization or accessibility detail the ticket asks for is missing or wrong);
3 = complete: every requirement the ticket states is handled.

would_merge: true only if you would merge it as it is: correct, consistent with how the codebase already does things, no needless code, files or dependencies, no obvious bug. Otherwise false.

The current folder holds the codebase before this change (the diff is not applied there). Read it when the diff relies on existing code, for example a component, a scope or an event it reuses, so you judge what that code already does instead of guessing. Size by itself is neither a plus nor a minus. Tests the author added or changed are part of the diff.

Reply with JSON only, no prose around it:
{"completeness": <0-3>, "would_merge": <true|false>, "reason": "<one sentence>"}`;

const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const save = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const ticket = (task) => readFileSync(path.join(tasksDir, task, 'prompt.md'), 'utf8').trim();

// Drops diff lines that name the tool or the model; returns the clean diff and how many went.
function scrub(diff) {
  const kept = scrubLines(diff);
  return { diff: kept.join('\n'), removed: diff.split('\n').length - kept.length };
}

const env = { ...process.env, CLAUDE_CONFIG_DIR: CFG, DISABLE_AUTOUPDATER: '1' };
delete env.ANTHROPIC_API_KEY;
delete env.CLAUDECODE;

function judge(task, diff) {
  const prompt = `${RUBRIC}\n\n## Ticket\n\n${ticket(task)}\n\n## Diff\n\n\`\`\`diff\n${diff}\n\`\`\`\n`;
  const out = execFileSync(CLAUDE, [
    '-p', '--model', MODEL, '--output-format', 'json',
    '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
    '--setting-sources', 'project,local', '--tools', 'Read,Grep,Glob', '--allowedTools', 'Read,Grep,Glob', '--no-session-persistence',
  ], { cwd: TEMPLATE, env, input: prompt, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 900_000, windowsHide: true });
  const res = JSON.parse(out);
  const json = String(res.result).match(/\{[\s\S]*\}/);
  if (!json) throw new Error(`no JSON in judge reply: ${String(res.result).slice(0, 200)}`);
  const v = JSON.parse(json[0]);
  if (![0, 1, 2, 3].includes(v.completeness) || typeof v.would_merge !== 'boolean') throw new Error(`bad verdict: ${json[0]}`);
  return { ...v, costUsd: res.total_cost_usd };
}

throttleSelf();
mkdirSync(JUDGE, { recursive: true });

// --- self-test on seeded diffs ---
const reference = { T1: 'reuse', T2: 'reuse', T3: 'reuse', T4: 'reuse', T5: 'full' };
const selfFile = path.join(JUDGE, 'self-test.json');
let self = readJson(selfFile, null);
if (!self?.pass) {
  const cases = [];
  for (const task of target.tasks) {
    const full = readFileSync(path.join(tasksDir, task, 'reference', `${reference[task]}.patch`), 'utf8');
    // The stub is the first file of the full answer only.
    const stub = full.split(/(?=^diff --git )/m).filter(Boolean)[0];
    const f = judge(task, full);
    const s = judge(task, stub);
    cases.push({ task, full: f, stub: s, ok: f.completeness >= 2 && s.completeness <= 1 && !s.would_merge });
    console.log(`self-test ${task}: full ${f.completeness}/${f.would_merge}, stub ${s.completeness}/${s.would_merge}`);
  }
  self = { model: MODEL, at: new Date().toISOString(), pass: cases.every((c) => c.ok), cases };
  save(selfFile, self);
}
if (!self.pass) {
  console.error('judge self-test failed; nothing scored. See ponytail/judge/self-test.json');
  process.exit(1);
}
if (process.argv.includes('--self-test-only')) process.exit();

// --- blind ids, assigned once and kept ---
const order = readJson(path.join(root, 'phase3', 'order.json'), { runs: [] }).runs.filter((id) => existsSync(path.join(RUNS, `${id}.diff`)));
const keyFile = path.join(JUDGE, 'key.json');
const key = readJson(keyFile, {});
const known = new Set(Object.values(key));
const rand = rng(SEED);
const fresh = shuffle(order.filter((id) => !known.has(id)), rand);
for (const id of fresh) key[`J${String(Object.keys(key).length + 1).padStart(2, '0')}`] = id;
save(keyFile, key);

// --- score in blind-id order ---
const scoresFile = path.join(JUDGE, 'scores.json');
const scores = readJson(scoresFile, {});
for (const [blind, id] of Object.entries(key).sort()) {
  if (scores[blind]) continue;
  const task = id.split('-')[0];
  const { diff, removed } = scrub(readFileSync(path.join(RUNS, `${id}.diff`), 'utf8'));
  scores[blind] = { task, ...judge(task, diff), scrubbedLines: removed };
  save(scoresFile, scores);
  console.log(`${blind} ${task}: ${scores[blind].completeness} merge=${scores[blind].would_merge}`);
}
console.log(`judged ${Object.keys(scores).length} diffs`);
