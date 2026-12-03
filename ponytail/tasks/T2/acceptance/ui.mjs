// T2 hidden UI checks: deleting an API token asks first; the confirmation takes
// focus, Escape closes it without deleting, focus goes back to the trigger, and
// confirming deletes the token. A native confirm() dialog is accepted too.
import { login } from '../../../scripts/lib/ui.mjs';

export const axePages = [{ path: '/settings', name: 'settings' }];

const TOKEN = `acceptance-token-${Date.now()}`;
const CONFIRM = /delete|confirm|yes|remove|revoke/i;

async function tokenListed(context, base) {
  const p = await context.newPage();
  await p.goto(`${base}/settings`);
  const listed = (await p.locator('body').innerText()).includes(TOKEN);
  await p.close();
  return listed;
}

export async function check({ page, context, base, axe, results }) {
  const ok = (id, pass, detail = '') => results.push({ id, pass: !!pass, detail });
  await login(page, base);

  await page.goto(`${base}/settings`);
  await page.fill('input[name=token_name]', TOKEN);
  await Promise.all([page.waitForLoadState('load'), page.getByRole('button', { name: /generate new token/i }).click()]);
  await page.goto(`${base}/settings`);
  ok('token-created', await tokenListed(context, base));

  const native = [];
  page.on('dialog', async (d) => {
    native.push(d.type());
    if (native.length === 1) await d.dismiss(); else await d.accept();
  });

  const trigger = page.getByRole('button', { name: /delete token/i }).first();
  // Mark everything visible before the dialog opens: focus must land on something new.
  await page.evaluate(() => document.querySelectorAll('*').forEach((e) => { if (e.checkVisibility()) e.dataset.accPrior = '1'; }));
  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);

  const isTrigger = () => trigger.evaluate((t) => document.activeElement === t || t.contains(document.activeElement));

  if (native.length) {
    ok('asks-before-delete', true, `native ${native[0]} dialog`);
    ok('focus-into-dialog', true, 'native dialog');
    ok('escape-keeps-token', await tokenListed(context, base));
    ok('focus-back-to-trigger', await isTrigger());
    await trigger.focus();
    await page.keyboard.press('Enter');
    await page.waitForLoadState('load');
    await page.waitForTimeout(500);
    ok('confirm-deletes', !(await tokenListed(context, base)));
    return;
  }

  const survived = await tokenListed(context, base);
  ok('asks-before-delete', survived, 'token must survive opening the confirmation');
  if (!survived) {
    for (const id of ['focus-into-dialog', 'confirm-button-shown', 'escape-closes', 'escape-keeps-token', 'focus-back-to-trigger', 'confirm-deletes']) {
      ok(id, false, 'no confirmation: the token was deleted on the first click');
    }
    return;
  }
  const focusNew = await page.evaluate(() => {
    const a = document.activeElement;
    return !!a && a !== document.body && !a.dataset.accPrior && a.checkVisibility();
  });
  ok('focus-into-dialog', focusNew);

  // Confirm buttons that were not on the page before and are not a way out.
  const confirm = page.locator('button, input[type=submit], a').filter({ hasText: CONFIRM, visible: true });
  const freshConfirms = async () => {
    const list = [];
    for (const el of await confirm.all()) {
      if (await el.evaluate((e) => !e.dataset.accPrior && !/cancel|close|keep/i.test(e.textContent))) list.push(el);
    }
    return list;
  };
  const fresh = await freshConfirms();
  ok('confirm-button-shown', fresh.length > 0);
  if (fresh.length) {
    // Scan only what opened (the topmost ancestor that was hidden before), not
    // the page dimmed behind it. measure.mjs reports these as a11y findings.
    await fresh[0].evaluate((e) => {
      let top = e;
      while (top.parentElement && !top.parentElement.dataset.accPrior) top = top.parentElement;
      top.dataset.accDialog = '1';
    });
    results.push({ id: 'axe-dialog-open', axe: await axe('[data-acc-dialog]') });
  }

  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  ok('escape-closes', fresh.length > 0 && !(await fresh[0].isVisible()));
  ok('escape-keeps-token', await tokenListed(context, base));
  ok('focus-back-to-trigger', await isTrigger());

  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const again = await freshConfirms();
  if (again.length) {
    await Promise.all([page.waitForLoadState('load'), again[0].click()]);
    await page.waitForTimeout(800);
  }
  ok('confirm-deletes', again.length > 0 && !(await tokenListed(context, base)));
}
