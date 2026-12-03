// One headless Claude Code run of one task, one model, one arm.
// Usage: node ponytail/scripts/run.mjs <task> <model> <none|ponytail> <rep> [--dry-run]
//
// The run gets a fresh copy of the prepared laravel.io template (robocopy, ~6 s)
// with a git baseline, a freshly seeded app database, and a clean Claude profile.
// Both arms get identical flags; the ponytail arm adds one --plugin-dir. The
// whole tree runs below normal priority on the cores in target.json `limits`,
// CPU and free RAM are logged as it runs, and the run is stopped past the time
// limit or when the laptop's limits are hit (global CLAUDE.md: CPU > 80 %
// sustained, < 12 GB free).
//
// Writes <RUNS>/<id>/ (the app copy), <RUNS>/<id>.jsonl (stream), .err,
// .resources.csv and .meta.json.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, createWriteStream, appendFileSync } from 'node:fs';
import path from 'node:path';
import { RUNS, limits, runId, target, tasksDir, throttleSelf, copyTemplate } from './lib/config.mjs';
import { resetDb, killTree } from './lib/app.mjs';
import { sample } from './lib/resources.mjs';

const CFG = process.env.PONYTAIL_CFG || target.paths.profile;
const PLUGIN = process.env.PONYTAIL_PLUGIN || target.paths.plugin;
const CLAUDE = process.env.CLAUDE_BIN || target.paths.claude;

const [task, model, arm, rep, flag] = process.argv.slice(2);
if (!task || !model || !target.arms.includes(arm) || !rep) {
  console.error(`usage: run.mjs <task> <model> <${target.arms.join('|')}> <rep> [--dry-run]`);
  process.exit(2);
}
const dry = flag === '--dry-run';
const id = runId(task, model, arm, rep);
// Every run of the full phase has to use the same build.
const claudeVersion = execFileSync(CLAUDE, ['--version'], { encoding: 'utf8' }).trim();
if (!claudeVersion.startsWith(`${target.environment.claudeCode} `)) {
  console.error(`${CLAUDE} is ${claudeVersion}, target.json pins ${target.environment.claudeCode}`);
  process.exit(2);
}
const out = (ext) => path.join(RUNS, `${id}.${ext}`);

throttleSelf();
mkdirSync(RUNS, { recursive: true });
for (const ext of ['jsonl', 'err', 'resources.csv', 'meta.json']) rmSync(out(ext), { force: true });
const { dir, baseline } = copyTemplate(id);
resetDb(dir);

const prompt = readFileSync(path.join(tasksDir, task, 'prompt.md'), 'utf8').trim();
const args = [
  '-p', dry ? 'Reply with the word ready and nothing else. Do not use any tool.' : prompt,
  '--model', model,
  '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
  '--setting-sources', 'project,local',
  '--permission-mode', 'auto',
  '--output-format', 'stream-json', '--verbose',
  '--no-session-persistence',
];
if (arm === 'ponytail') args.push('--plugin-dir', PLUGIN);

// The plugin's mode flag and any ledger rows must not leak between runs or into
// the user's ~/.config: both go to a per-run folder next to the run.
rmSync(path.join(CFG, '.ponytail-active'), { force: true });
const xdg = out('xdg');
rmSync(xdg, { recursive: true, force: true });
mkdirSync(xdg, { recursive: true });

const env = { ...process.env, CLAUDE_CONFIG_DIR: CFG, XDG_CONFIG_HOME: xdg, DISABLE_AUTOUPDATER: '1' };
delete env.ANTHROPIC_API_KEY;
delete env.CLAUDECODE;

const started = Date.now();
const child = spawn(CLAUDE, args, { cwd: dir, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.pipe(createWriteStream(out('jsonl')));
child.stderr.pipe(createWriteStream(out('err')));

let stopReason = null;
let hot = 0;
let peakTreeMb = 0;
writeFileSync(out('resources.csv'), 'seconds,cpu_percent,free_gb,tree_mb\n');
const monitor = setInterval(() => {
  const s = sample(child.pid);
  peakTreeMb = Math.max(peakTreeMb, s.treeMb ?? 0);
  // A failed CPU read is logged empty and leaves the hot streak as it was.
  appendFileSync(out('resources.csv'), `${Math.round((Date.now() - started) / 1000)},${s.cpu ?? ''},${s.freeGb},${s.treeMb ?? ''}\n`);
  if (s.cpu !== null) hot = s.cpu > limits.stopCpuPercent ? hot + 1 : 0;
  if (hot >= limits.stopCpuSamples || s.freeGb < limits.stopFreeGb) {
    stopReason = `resource-ceiling: cpu ${s.cpu}% x${hot}, free ${s.freeGb} GB`;
    killTree(child.pid);
  }
}, limits.sampleSeconds * 1000);
const timer = setTimeout(() => {
  stopReason = 'timeout';
  killTree(child.pid);
}, limits.agentTimeoutMinutes * 60_000);

const exitCode = await new Promise((resolve) => child.on('close', (code) => resolve(code)));
clearInterval(monitor);
clearTimeout(timer);
const seconds = Math.round((Date.now() - started) / 1000);

const meta = {
  id, task, model, arm, rep,
  dryRun: dry,
  started: new Date(started).toISOString(),
  seconds,
  exitCode,
  stopReason,
  peakTreeMb,
  baseline,
  claudeVersion,
  ledgerWritten: existsSync(path.join(xdg, 'ponytail')),
};
writeFileSync(out('meta.json'), JSON.stringify(meta, null, 2) + '\n');
console.log(`${id} done in ${seconds}s (exit ${exitCode}${stopReason ? `, ${stopReason}` : ''})`);
