// Run-time check of the blind sample (ponytail/judge/owner-key.json): serves the
// sampled runs of T1, T2, T4 and T5 in the real app, one at a time, and measures
// what the two blind readers claimed about them from the code alone: where the
// T2 dialog opens and how tall its trigger is, whether the T1 form holds its
// fields, how many queries the T4 and T5 changes add, and whether a T5 reply
// can still be edited after its last editor's account is deleted. T3 has no
// claim that needs a running app, so it is not served.
//
// Writes ponytail/judge/sample-check.json; the screenshots go next to the
// owner's page (outside the repo).
//
// Usage: node ponytail/scripts/sample-check.mjs [T1 T2 T4 T5]
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ensureDb, php, resetDb, startApp } from './lib/app.mjs';
import { OWNER_PAGE, RUNS, TEMPLATE, readJson, root, throttleSelf } from './lib/config.mjs';
import { login } from './lib/ui.mjs';

const only = process.argv.slice(2);
const PROBE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sample-probe.php');
const SHOTS = path.join(OWNER_PAGE, 'visual');
const resultsFile = path.join(root, 'judge', 'sample-check.json');
const key = readJson(path.join(root, 'judge', 'owner-key.json'));
const results = readJson(resultsFile, {});
const DIALOG = 'dialog[open], [role=dialog], [role=alertdialog], .modal-content';

// The last line the probe prints is its JSON.
const probe = (dir, scenario, args = {}) => JSON.parse(php(dir, [PROBE, scenario, JSON.stringify(args)], { timeout: 180_000 }).trim().split('\n').pop());

throttleSelf();
mkdirSync(SHOTS, { recursive: true });
await ensureDb();

// Runs `fn` on the task's sampled runs, by blind id, after the untouched
// template where that shows the starting point. Every copy gets a fresh
// database; with `serve` it is also started and opened in a browser.
let browser;
async function check(task, { serve, withTemplate }, fn) {
  if (only.length && !only.includes(task)) return;
  const sampled = Object.keys(key).filter((blind) => key[blind].startsWith(`${task}-`));
  for (const blind of [...(withTemplate ? [null] : []), ...sampled]) {
    const name = blind ?? `${task}-template`;
    const dir = blind ? path.join(RUNS, key[blind]) : TEMPLATE;
    const entry = (results[name] = { task, run: blind ? key[blind] : 'template' });
    console.log(`--- ${name} ${entry.run}`);
    let app;
    let context;
    try {
      resetDb(dir);
      if (serve) {
        app = await startApp(dir);
        browser ??= await chromium.launch();
        context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      }
      await fn({ dir, entry, isTemplate: !blind, base: app?.base, page: await context?.newPage(), shotPath: (what) => path.join(SHOTS, `${name}-${what}.png`) });
    } catch (e) {
      entry.error = String(e.stderr || e.message || e).slice(-600);
      console.log('   error:', entry.error);
    } finally {
      await context?.close();
      app?.stop();
      writeFileSync(resultsFile, JSON.stringify(results, null, 2) + '\n');
    }
  }
}

// T2: the "Delete Token" row and the confirmation.
await check('T2', { serve: true, withTemplate: true }, async ({ page, base, entry, isTemplate, shotPath }) => {
  await login(page, base);
  await page.goto(`${base}/settings`);
  await page.fill('input[name=token_name]', 'demo-token');
  await Promise.all([page.waitForLoadState('load'), page.getByRole('button', { name: /generate new token/i }).click()]);
  await page.goto(`${base}/settings`);
  const section = page.locator('section[aria-labelledby=api_token_settings_heading]');
  const trigger = page.getByRole('button', { name: /delete token/i }).first();
  const height = async (locator) => Math.round((await locator.boundingBox()).height);
  entry.triggerHeight = await height(trigger);
  entry.rowHeight = await height(page.locator('li', { hasText: 'demo-token' }).first());
  entry.otherButtonHeight = await height(page.getByRole('button', { name: /generate new token/i }));
  await section.scrollIntoViewIfNeeded();
  await section.screenshot({ path: shotPath('row') });
  if (isTemplate) return;

  await trigger.click();
  // Fixed waits here and after Escape: the modal's transition has to finish
  // before its position means anything.
  await page.waitForTimeout(700);
  await page.screenshot({ path: shotPath('dialog') });
  // For x-modal the match is the full-screen wrapper, so left/top are 0 there;
  // for a native <dialog> or a panel of its own they say where it opened.
  entry.dialog = await page.evaluate((selector) => {
    const el = [...document.querySelectorAll(selector)].find((e) => e.checkVisibility());
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { tag: el.tagName.toLowerCase(), left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), viewport: [innerWidth, innerHeight], focused: document.activeElement?.textContent?.trim().slice(0, 40) ?? null };
  }, DIALOG);
  // Eight Tab presses: does focus stay inside the dialog? (A native modal
  // dialog passes through the browser's own UI, which reads as "outside".)
  entry.tabStaysInside = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    entry.tabStaysInside.push(await page.evaluate((selector) => !![...document.querySelectorAll(selector)].find((e) => e.checkVisibility())?.contains(document.activeElement), DIALOG));
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  entry.closedByEscape = await page.evaluate((selector) => ![...document.querySelectorAll(selector)].some((e) => e.checkVisibility()), DIALOG);
});

// T1: the article form with the new date field.
await check('T1', { serve: true, withTemplate: true }, async ({ page, base, entry, shotPath }) => {
  await login(page, base);
  await page.goto(`${base}/articles/create`);
  await page.screenshot({ path: shotPath('form'), fullPage: true });
  entry.dateInputs = await page.locator('input[type=date]').count();
  // Unbalanced markup would show as a form whose fields ended up outside it.
  entry.form = await page.evaluate(() => {
    const form = [...document.querySelectorAll('form')].find((f) => f.querySelector('[name=title]'));
    if (!form) return null;
    const date = document.querySelector('input[type=date]');
    return {
      fieldsInsideForm: Object.fromEntries(['title', 'body', 'original_url', 'tags[]', 'hero_image_id'].map((n) => [n, !!form.querySelector(`[name="${n}"]`)])),
      dateInsideForm: date ? form.contains(date) : null,
      submitInsideForm: !!form.querySelector('button[type=submit], button:not([type])'),
      formWidth: Math.round(form.getBoundingClientRect().width),
    };
  });
});

// T5: the "Edit history" link and page, the queries a guest's visit to the
// thread runs on the history table, and the edit after the last editor's
// account is gone. The untouched template has no history to show.
await check('T5', { serve: true, withTemplate: false }, async ({ dir, page, base, entry, shotPath }) => {
  const setup = probe(dir, 't5-setup');
  await login(page, base);
  await page.goto(`${base}/forum/${setup.slug}`);
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: shotPath('thread'), fullPage: true });
  const links = page.getByRole('link', { name: /history/i });
  entry.historyLinksForAdmin = await links.count();
  if (entry.historyLinksForAdmin) {
    const href = await links.first().getAttribute('href');
    await Promise.all([page.waitForLoadState('load'), links.first().click()]);
    await page.screenshot({ path: shotPath('history'), fullPage: true });
    const guest = await browser.newContext();
    const guestPage = await guest.newPage();
    const response = await guestPage.goto(new URL(href, base).href);
    entry.guestOnHistory = { status: response.status(), landedOn: new URL(guestPage.url()).pathname.replace(/\d+/g, ':id') };
    await guestPage.goto(`${base}/forum/${setup.slug}`);
    entry.historyLinksForGuest = await guestPage.getByRole('link', { name: /history/i }).count();
    await guest.close();
  }
  const visit = probe(dir, 't5-queries', setup);
  entry.guestThreadPage = { queries: visit.total, onHistoryTable: visit.matches };
  Object.assign(entry, probe(dir, 't5-fk', setup));
  // The connection details at the end of a database error say nothing.
  if (entry.error) entry.error = entry.error.replace(/\s*\(Connection:.*$/s, '');
});
await browser?.close();

// T4: the lookups the cache invalidation adds to the app's own jobs (nothing to
// see on a page). The totals move by a query or two between runs of the same
// code, so the added lookups are the figure to read.
await check('T4', { serve: false, withTemplate: true }, ({ dir, entry }) => {
  for (const [job, { total, matches }] of Object.entries(probe(dir, 't4'))) entry[job] = { queries: total, authorLookups: matches };
});
console.log('done');
