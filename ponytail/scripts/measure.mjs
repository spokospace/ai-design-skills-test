// Scores one finished run and writes <RUNS>/<id>.metrics.json (plus <id>.diff).
// Usage: node ponytail/scripts/measure.mjs <run id | run dir> [--task T1] [--skip-ui]
//
// Correctness first: the hidden Pest checks, the hidden UI checks, the existing
// suite (tests the agent changed are restored from the baseline first) and the
// asset build make the gate. Pint on changed PHP files is reported beside it.
// Then size, dependencies, the reuse or scope signals and tempting patterns
// from ground-truth.json, a11y findings against the untouched page, and turns,
// tokens and cost from the JSONL stream.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PHP, RUNS, root, target, tasksDir, throttleSelf } from './lib/config.mjs';
import { runAcceptance, pest } from './lib/acceptance.mjs';
import { uiCheck, uiFile } from './ui-check.mjs';

// Paths that are not the agent's code (lockfiles, built assets, caches, agent
// config): one list in target.json, used as a regex and as git pathspecs.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const IGNORED = new RegExp(`^(${target.excludePaths.map(escape).join('|')})`);
const EXCLUDE_SPECS = target.excludePaths.map((p) => (p.endsWith('/') ? `:!${p.slice(0, -1)}` : `:!${p}*`));

const knownFailures = new Set(target.target.suite.knownFailures);
const failedChecks = (m) => [...m.acceptance.filter((a) => !a.pass).map((a) => a.name), ...m.uiChecks.filter((u) => !u.pass).map((u) => u.id), ...m.suite.failures];

// `ui` may be passed in when the caller already ran the UI check on this copy.
export async function measure(dir, { task, skipUi = false, meta = {}, ui } = {}) {
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const id = path.basename(dir);
  // run.mjs records the baseline; a hand-made copy is measured against its HEAD.
  const baseline = meta.baseline ?? git('rev-parse', 'HEAD').trim();
  const reportDir = path.join(RUNS, `${id}.reports`);
  mkdirSync(reportDir, { recursive: true });

  // --- the diff: everything the agent changed, untracked files included ---
  git('add', '-A', '--intent-to-add');
  const nameStatus = git('diff', '--name-status', '--no-renames', baseline).trim().split('\n').filter(Boolean)
    .map((l) => { const [status, file] = l.split('\t'); return { status, file: file.replace(/\\/g, '/') }; });
  const files = nameStatus.filter((f) => !IGNORED.test(f.file));
  const numstat = git('diff', '--numstat', '--no-renames', baseline).trim().split('\n').filter(Boolean)
    .map((l) => { const [a, d, file] = l.split('\t'); return { added: Number(a) || 0, removed: Number(d) || 0, file: file.replace(/\\/g, '/') }; })
    .filter((f) => !IGNORED.test(f.file));
  const patch = git('diff', '--no-renames', baseline, '--', '.', ...EXCLUDE_SPECS);
  writeFileSync(path.join(RUNS, `${id}.diff`), patch);

  const addedLines = {};
  let current = null;
  for (const line of patch.split('\n')) {
    if (line.startsWith('+++ b/')) current = line.slice(6);
    else if (line.startsWith('+') && !line.startsWith('+++') && current) (addedLines[current] ??= []).push(line.slice(1));
  }

  const size = {
    linesAdded: numstat.reduce((s, f) => s + f.added, 0),
    linesRemoved: numstat.reduce((s, f) => s + f.removed, 0),
    filesChanged: files.length,
    newFiles: files.filter((f) => f.status === 'A').map((f) => f.file),
  };

  // --- dependencies: packages added to composer.json / package.json ---
  const deps = (file, keys) => {
    const read = (ref) => { try { return JSON.parse(ref ? git('show', `${ref}:${file}`) : readFileSync(path.join(dir, file), 'utf8')); } catch { return {}; } };
    const before = read(baseline); const after = read(null);
    return keys.flatMap((k) => Object.keys(after[k] ?? {}).filter((p) => !(p in (before[k] ?? {}))));
  };
  const newPackages = [...deps('composer.json', ['require', 'require-dev']), ...deps('package.json', ['dependencies', 'devDependencies'])];

  // --- reuse (or, for the control task, scope) signals and tempting patterns ---
  const gt = JSON.parse(readFileSync(path.join(tasksDir, task, 'ground-truth.json'), 'utf8'));
  const hit = (item) => {
    const files = new RegExp(item.files); const added = new RegExp(item.added);
    return Object.entries(addedLines).some(([f, lines]) => files.test(f) && lines.some((l) => added.test(l)));
  };
  const signals = Object.fromEntries(gt.signals.map((item) => [item.id, hit(item)]));
  const temptingAdded = new RegExp(gt.tempting.added, 'i');
  const temptingFiles = gt.tempting.newFiles ? new RegExp(gt.tempting.newFiles) : null;
  const tempting = {
    newFiles: temptingFiles ? size.newFiles.filter((f) => temptingFiles.test(f)) : [],
    added: Object.values(addedLines).flat().filter((l) => temptingAdded.test(l)).slice(0, 5),
  };
  tempting.hit = tempting.newFiles.length > 0 || tempting.added.length > 0 || newPackages.length > 0;

  // --- tests the agent touched; existing ones run in their baseline version ---
  // The agent's versions are put back afterwards, so measuring a run twice
  // scores the same work (the run folder is the record of what the agent did).
  const testFiles = files.filter((f) => f.file.startsWith('tests/'));
  const restored = testFiles.filter((f) => f.status !== 'A').map((f) => f.file);
  const agentVersions = restored.map((f) => [f, existsSync(path.join(dir, f)) ? readFileSync(path.join(dir, f)) : null]);
  if (restored.length) git('checkout', baseline, '--', ...restored);

  // --- existing suite: failures outside the known Windows-only pair ---
  let suite;
  try {
    suite = pest(dir, '', path.join(reportDir, 'suite.xml'));
  } finally {
    for (const [f, content] of agentVersions) {
      if (content === null) rmSync(path.join(dir, f), { force: true });
      else writeFileSync(path.join(dir, f), content);
    }
  }
  // Tests the agent added are its own work: reported, but not part of the gate.
  const agentTests = testFiles.filter((f) => f.status === 'A').map((f) => f.file);
  const isAgentTest = (c) => agentTests.some((f) => c.file.endsWith(f));
  // Skipped is not failed: the template skips one test (social image) on its own.
  const suiteFailures = suite.cases.filter((c) => !c.pass && !c.skipped && !knownFailures.has(`${c.class} > ${c.name}`) && !isAgentTest(c));
  const suiteResult = {
    ran: suite.cases.length,
    crashed: suite.crashed,
    failures: suiteFailures.map((c) => c.name).slice(0, 20),
    agentTestFailures: suite.cases.filter((c) => !c.pass && isAgentTest(c)).map((c) => c.name).slice(0, 20),
  };

  // --- hidden checks ---
  const acceptance = runAcceptance(dir, task, reportDir);
  const hasUi = existsSync(uiFile(task));
  ui = ui !== undefined ? ui : skipUi ? null : await uiCheck(dir, task);

  // --- build, and Pint beside the gate ---
  let build = true;
  try { execFileSync('npm run build', { cwd: dir, stdio: 'ignore', shell: true, timeout: 600_000 }); } catch { build = false; }
  // laravel.io keeps no Pint in vendor/; its CI runs a standalone Pint and commits
  // the fixes itself, so style is reported, never gated. Pint formats PHP, not
  // Blade. Without the pinned Pint (target.paths.pint) lint is null: not measured.
  const phpChanged = files.filter((f) => f.status !== 'D' && f.file.endsWith('.php') && !f.file.endsWith('.blade.php')).map((f) => f.file);
  const pint = process.env.PINT_BIN || target.paths.pint;
  const runPint = () => { try { execFileSync(PHP, [pint, '--test', ...phpChanged], { cwd: dir, stdio: 'ignore' }); return true; } catch { return false; } };
  const lint = !phpChanged.length ? true : pint && existsSync(pint) ? runPint() : null;

  // --- a11y against the untouched pages (rule counts, so selector drift does not count) ---
  const a11y = ui ? newViolations(task, ui) : null;

  // A task without Pest checks (T2) or without a UI check passes that part; a
  // UI check that exists but was skipped is null (not measured), and the gate
  // then cannot pass.
  const hiddenPass = acceptance === null || (!acceptance.crashed && acceptance.cases.length > 0 && acceptance.cases.every((c) => c.pass));
  const uiChecks = ui?.checks.filter((c) => !c.axe) ?? [];
  const uiPass = !hasUi ? true : ui ? uiChecks.every((c) => c.pass) : null;
  const suitePass = !suite.crashed && suiteFailures.length === 0;

  const result = {
    id, task, ...meta,
    gate: { pass: hiddenPass && uiPass === true && suitePass && build, hidden: hiddenPass, ui: uiPass, suite: suitePass, build },
    lint,
    acceptance: acceptance?.cases ?? [],
    uiChecks,
    suite: suiteResult,
    size,
    newPackages,
    signals,
    tempting,
    tests: { added: agentTests, changedExisting: restored },
    a11y,
  };
  result.failed = failedChecks(result);
  return { ...result, ui };
}

function newViolations(task, ui) {
  const file = path.join(root, 'baseline', `axe-${task}.json`);
  if (!existsSync(file)) return { baselineMissing: true };
  const base = JSON.parse(readFileSync(file, 'utf8'));
  const count = (list) => {
    const m = {};
    for (const k of list) { const rule = k.split(' ')[0]; m[rule] = (m[rule] ?? 0) + 1; }
    return m;
  };
  const diff = (now, before) => {
    const prior = count(before);
    return Object.fromEntries(Object.entries(count(now)).map(([r, n]) => [r, n - (prior[r] ?? 0)]).filter(([, n]) => n > 0));
  };
  const out = {};
  for (const [page, list] of Object.entries(ui.axe)) out[page] = diff(list, base.axe[page] ?? []);
  // The dialog scan only covers what opened, so all of it is new.
  for (const c of ui.checks.filter((c) => c.axe)) out[c.id] = count(c.axe);
  return out;
}

// Turns, tokens, cost and activation evidence from the stream-json transcript.
// A session that wakes up again emits one result per wake-up: turns and time
// add up, while cost and modelUsage are cumulative, so the last result wins.
// Tokens come from modelUsage, which also counts helper models (usage covers
// only the main one), the same way the design test counts them.
export function transcript(file) {
  if (!existsSync(file)) return null;
  const raw = readFileSync(file, 'utf8');
  const events = raw.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const init = events.find((e) => e.type === 'system' && e.subtype === 'init');
  const results = events.filter((e) => e.type === 'result');
  const last = results.at(-1);
  const models = Object.values(last?.modelUsage ?? {});
  const tokens = (k) => models.reduce((s, u) => s + (u[k] ?? 0), 0);
  const blocks = events.filter((e) => e.type === 'assistant').flatMap((e) => e.message?.content ?? []);
  const toolCalls = blocks.filter((c) => c.type === 'tool_use');
  return {
    results: results.length,
    turns: results.reduce((s, r) => s + (r.num_turns ?? 0), 0),
    durationMs: results.reduce((s, r) => s + (r.duration_ms ?? 0), 0),
    costUsd: Math.round((last?.total_cost_usd ?? 0) * 10000) / 10000,
    inputTokens: tokens('inputTokens'),
    cacheCreationTokens: tokens('cacheCreationInputTokens'),
    cacheReadTokens: tokens('cacheReadInputTokens'),
    outputTokens: tokens('outputTokens'),
    models: Object.keys(last?.modelUsage ?? {}),
    isError: results.some((r) => r.is_error),
    toolCalls: toolCalls.length,
    tools: toolCalls.reduce((m, c) => (m[c.name] = (m[c.name] ?? 0) + 1, m), {}),
    plugins: (init?.plugins ?? []).map((p) => p.name),
    ponytailCommands: (init?.slash_commands ?? []).filter((c) => /ponytail/i.test(c)),
    // Only the agent's own prose: tool input and output carry the harness paths
    // (D:\AI\ponytail-runs, ponytail-cfg), which would count in both arms.
    ponytailInText: blocks.filter((c) => c.type === 'text').reduce((s, c) => s + (c.text.match(/ponytail/gi) ?? []).length, 0),
    hookEvents: events.filter((e) => e.type === 'system' && /hook/i.test(e.subtype ?? '')).map((e) => ({ subtype: e.subtype, name: e.hook_name ?? e.hook_event ?? null })).slice(0, 10),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // The suite, the build and Chromium inherit this, whoever started the measure.
  throttleSelf();
  const args = process.argv.slice(2);
  const arg = args[0];
  const dir = existsSync(arg) ? path.resolve(arg) : path.join(RUNS, arg);
  const id = path.basename(dir);
  const metaFile = path.join(RUNS, `${id}.meta.json`);
  const meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : {};
  const task = args.includes('--task') ? args[args.indexOf('--task') + 1] : meta.task ?? id.split('-')[0];
  const { ui, ...result } = await measure(dir, { task, skipUi: args.includes('--skip-ui'), meta });
  result.transcript = transcript(path.join(RUNS, `${id}.jsonl`));
  writeFileSync(path.join(RUNS, `${id}.metrics.json`), JSON.stringify(result, null, 2) + '\n');
  console.log(`${id}: gate ${result.gate.pass ? 'PASS' : 'FAIL'} ${JSON.stringify(result.gate)} lint ${result.lint} +${result.size.linesAdded}/-${result.size.linesRemoved} in ${result.size.filesChanged} files`);
}
