// Runs one task's hidden UI checks and axe scans against an app folder.
// Usage: node ponytail/scripts/ui-check.mjs <app dir> <task> [--no-reset]
// Prints JSON: { checks: [{id, pass, detail}], axe: { <page>: [violation keys] } }
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { startApp, resetDb } from './lib/app.mjs';
import { tasksDir } from './lib/config.mjs';
import { axe, login } from './lib/ui.mjs';

export const uiFile = (task) => path.join(tasksDir, task, 'acceptance', 'ui.mjs');

export async function uiCheck(dir, task, { reset = true } = {}) {
  const file = uiFile(task);
  if (!existsSync(file)) return null;
  const mod = await import(pathToFileURL(file).href);
  if (reset) resetDb(dir);
  const app = await startApp(dir);
  const browser = await chromium.launch();
  const out = { checks: [], axe: {} };
  try {
    for (const p of mod.axePages ?? []) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await login(page, app.base);
      await page.goto(app.base + p.path);
      out.axe[p.name] = await axe(page);
      await context.close();
    }
    if (mod.check) {
      const context = await browser.newContext();
      const page = await context.newPage();
      try {
        await mod.check({ page, context, base: app.base, axe: (include) => axe(page, include), results: out.checks });
      } catch (e) {
        out.checks.push({ id: 'ui-check-crashed', pass: false, detail: String(e.message ?? e).slice(0, 400) });
      }
      await context.close();
    }
  } finally {
    await browser.close();
    app.stop();
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, task, flag] = process.argv.slice(2);
  console.log(JSON.stringify(await uiCheck(dir, task, { reset: flag !== '--no-reset' }), null, 2));
}
