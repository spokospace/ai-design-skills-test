// Prints a ui-check.mjs JSON file as a short pass/fail list.
// Usage: node ponytail/scripts/show-ui.mjs <file.json>
import { readFileSync } from 'node:fs';

const raw = readFileSync(process.argv[2], 'utf8');
const r = JSON.parse(raw.slice(raw.indexOf('{')));
for (const c of r.checks) {
  if (c.axe) console.log('  ', c.id, c.axe.length ? c.axe : 'no violations');
  else console.log(c.pass ? 'OK' : 'XX', c.id, (c.detail || '').slice(0, 140));
}
for (const [name, list] of Object.entries(r.axe)) console.log('axe', name, list.length);
