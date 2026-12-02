// Starts one run's copy of laravel.io on a free port for the UI checks and stops
// it again, killing the whole process tree so no php.exe is left behind.
import { spawn, execFileSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { PHP } from './config.mjs';

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

export function artisan(dir, args, opts = {}) {
  // `artisan test` hands its options to Pest, which rejects --no-interaction.
  const tail = args[0] === 'test' ? [] : ['--no-interaction'];
  return execFileSync(PHP, ['artisan', ...args, ...tail], {
    cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...opts,
  });
}

// Fresh schema and seed data in the app database the UI checks log in to.
// The seeder draws random Faker data and now and then hits a unique key, so a
// failed seed is retried before the run is given up.
export function resetDb(dir) {
  for (let attempt = 1; ; attempt++) {
    try {
      artisan(dir, ['migrate:fresh', '--seed', '--force'], { timeout: 300_000 });
      return;
    } catch (e) {
      if (attempt >= 3) throw new Error(`migrate:fresh --seed failed 3 times in ${dir}: ${String(e.stderr || e.stdout || e.message).slice(-600)}`);
    }
  }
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
