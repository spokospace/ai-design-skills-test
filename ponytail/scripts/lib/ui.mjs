// Browser helpers for the hidden UI checks: log in as the seeded user and run
// axe with the WCAG 2.2 A/AA tags (measure.mjs compares with the untouched app).
import AxeBuilder from '@axe-core/playwright';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

// laravel.io's seeder creates this account (README: "testing" / "password").
export async function login(page, base) {
  await page.goto(`${base}/login`);
  await page.fill('#username', 'testing');
  await page.fill('#password', 'password');
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.getByRole('button', { name: 'Sign in', exact: true }).click()]);
}

// Violations as stable keys (rule + target), so a run can be diffed against the baseline.
export async function axe(page, include) {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}`));
}
