// The pinned setup from target.json, read once, with the environment overrides,
// plus the pieces every script shares: the run id, the CPU budget and a fresh
// copy of the template. Windows only (robocopy, PowerShell, CIM).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// A JSON file; with a fallback, a missing file gives the fallback instead of throwing.
export const readJson = (file, fallback) => (fallback !== undefined && !existsSync(file) ? fallback : JSON.parse(readFileSync(file, 'utf8')));

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const tasksDir = path.join(root, 'tasks');
export const target = readJson(path.join(root, 'target.json'));
export const limits = target.limits;

export const RUNS = process.env.PONYTAIL_RUNS || target.paths.runs;
export const TEMPLATE = process.env.PONYTAIL_TEMPLATE || target.paths.template;
// The owner's blind sample page and the screenshots of the sample: local, next
// to the runs, not in the repo.
export const OWNER_PAGE = path.join(path.dirname(RUNS), 'ponytail-owner');
// The real php.exe: Herd's `php` on PATH is a .bat, which spawn() cannot start
// without a shell (and a shell would leave php.exe orphaned on taskkill).
export const PHP = process.env.PHP_BIN || target.paths.php;

export const runId = (task, model, arm, rep) => `${task}-${model.replace(/^claude-/, '')}-${arm}-${rep}`;

// Below normal priority on the cores in limits.affinity; every child process
// (claude, php, composer, npm, Chromium) inherits both.
export function throttleSelf() {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${process.pid}).ProcessorAffinity = [IntPtr]${limits.affinity}`]);
}

// A fresh copy of the prepared template at RUNS/<name>. Anything uncommitted in
// the template is committed in the copy, so the returned baseline is exactly
// what the agent (or a reference patch) starts from.
export function copyTemplate(name) {
  const dir = path.join(RUNS, name);
  rmSync(dir, { recursive: true, force: true });
  // robocopy exits 1 when it copied files; 8 and above are failures.
  try {
    execFileSync('robocopy', [TEMPLATE, dir, '/E', '/MT:4', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'], { stdio: 'ignore' });
  } catch (e) {
    if ((e.status ?? 16) >= 8) throw new Error(`robocopy failed with ${e.status}`);
  }
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  if (git('status', '--porcelain')) git('-c', 'user.name=baseline', '-c', 'user.email=baseline@localhost', 'commit', '-qam', 'baseline');
  return { dir, baseline: git('rev-parse', 'HEAD') };
}
