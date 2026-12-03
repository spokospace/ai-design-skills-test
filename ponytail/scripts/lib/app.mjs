// Starts one run's copy of laravel.io on a free port for the UI checks and stops
// it again, killing the whole process tree so no php.exe is left behind.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { PHP, TEMPLATE, target } from './config.mjs';

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

// PHP inside one run's copy of the app; returns stdout.
export const php = (dir, args, opts = {}) => execFileSync(PHP, args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...opts });

// `artisan test` hands its options to Pest, which rejects --no-interaction.
export const artisan = (dir, args, opts = {}) => php(dir, ['artisan', ...args, ...(args[0] === 'test' ? [] : ['--no-interaction'])], opts);

const db = target.database;
const mysql = (tool, args, opts = {}) => execFileSync('docker', ['exec', '-i', '-e', `MYSQL_PWD=${db.password}`, db.container, tool, '-u', db.user, ...args], { maxBuffer: 1 << 28, windowsHide: true, ...opts });

// Starts the database container, which is stopped between jobs, and waits up
// to two minutes for MySQL to answer.
export async function ensureDb() {
  execFileSync('docker', ['start', db.container], { stdio: 'ignore' });
  for (let attempt = 1; ; attempt++) {
    try {
      return void mysql('mysqladmin', ['ping'], { stdio: 'ignore' });
    } catch {
      if (attempt >= 60) throw new Error(`MySQL in ${db.container} does not answer`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

// Hash of everything that shapes the seeded database: migrations, schema dump,
// seeders and factories.
function databaseKey(dir) {
  const hash = createHash('sha256');
  const walk = (rel) => {
    for (const e of readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.posix.join(rel, e.name);
      if (e.isDirectory()) walk(p);
      else hash.update(p).update(readFileSync(path.join(dir, p)));
    }
  };
  walk('database');
  return hash.digest('hex').slice(0, 16);
}

// The seeder draws random Faker data and now and then hits a unique key, so a
// failed seed is retried before giving up.
function seed(dir) {
  for (let attempt = 1; ; attempt++) {
    try {
      return artisan(dir, ['migrate:fresh', '--seed', '--force'], { timeout: 300_000 });
    } catch (e) {
      if (attempt >= 3) throw new Error(`migrate:fresh --seed failed 3 times in ${dir}: ${String(e.stderr || e.stdout || e.message).slice(-600)}`);
    }
  }
}

// Fresh schema and seed data in the app database the UI checks log in to.
// While dir's database/ folder is the template's (every run before the agent
// starts, and runs that add no migration), the seeded state is restored from a
// dump: 4 s instead of 49 s, and the same seed data every time. Otherwise it is
// migrated and seeded from scratch, and only the template's state is dumped.
export function resetDb(dir) {
  const key = databaseKey(dir);
  const dump = path.join(target.paths.seedDumps, `${key}.sql`);
  if (existsSync(dump)) return void mysql('mysql', [], { input: readFileSync(dump) });
  seed(dir);
  if (key !== databaseKey(TEMPLATE)) return;
  mkdirSync(target.paths.seedDumps, { recursive: true });
  // --add-drop-database: a restore also drops tables a previous run's migration added.
  writeFileSync(`${dump}.tmp`, mysql('mysqldump', ['--single-transaction', '--routines', '--triggers', '--add-drop-database', '--databases', db.name]));
  renameSync(`${dump}.tmp`, dump);
}

export async function startApp(dir) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  // PHP's own server with Laravel's router, as `artisan serve` runs it, but
  // started directly: `serve` drops most environment variables, and APP_URL has
  // to be this port or every route() in a form points at localhost:8000.
  const router = path.join(dir, 'vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php');
  const proc = spawn(PHP, ['-S', `127.0.0.1:${port}`, router], {
    cwd: path.join(dir, 'public'),
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, APP_URL: base, APP_ENV: 'local', DEBUGBAR_ENABLED: 'false', SESSION_DRIVER: 'file',
      // APP_NAME is "Laravel.io", so the default cookie is "laravel.io_session", and PHP
      // turns the dot in an incoming cookie name into "_": the session would never come back.
      SESSION_COOKIE: 'lio_session' },
  });
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${base}/login`);
      if (r.status < 500) {
        // A crash in the caller must not leave the server running.
        const onExit = () => killTree(proc.pid);
        process.once('exit', onExit);
        return { base, stop: () => { process.off('exit', onExit); killTree(proc.pid); } };
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  killTree(proc.pid);
  throw new Error(`app in ${dir} did not start on ${base}`);
}

export function killTree(pid) {
  try {
    execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {}
}
