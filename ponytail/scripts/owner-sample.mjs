// The owner's blind sample (spec "Blind review"): one diff per task x arm x
// model cell (20), picked and shuffled with a fixed seed, shown under blind ids
// on a local HTML page with the same rubric the judge gets. Scores are kept in
// the browser and exported as JSON; `--record <file>` reads that export into
// ponytail/judge/owner-scores.json next to the key.
//
// Usage: node ponytail/scripts/owner-sample.mjs            (writes the page)
//        node ponytail/scripts/owner-sample.mjs --record <owner-scores.json>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RUNS, root, runId, target, tasksDir } from './lib/config.mjs';
import { rng, scrubLines, shuffle } from './lib/seeded.mjs';

const SEED = 2917;
const JUDGE = path.join(root, 'judge');
const PAGE_DIR = path.join(path.dirname(RUNS), 'ponytail-owner');
const keyFile = path.join(JUDGE, 'owner-key.json');
const save = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n');

if (process.argv.includes('--record')) {
  const scores = JSON.parse(readFileSync(process.argv[process.argv.indexOf('--record') + 1], 'utf8'));
  const key = JSON.parse(readFileSync(keyFile, 'utf8'));
  const missing = Object.keys(key).filter((id) => !scores[id] || scores[id].completeness === undefined || scores[id].would_merge === undefined);
  if (missing.length) {
    console.error(`not scored yet: ${missing.join(', ')}`);
    process.exit(1);
  }
  save(path.join(JUDGE, 'owner-scores.json'), Object.fromEntries(Object.keys(key).map((id) => [id, scores[id]])));
  console.log(`recorded ${Object.keys(key).length} owner scores`);
  process.exit();
}

const rand = rng(SEED);
const picks = [];
for (const task of target.tasks) {
  for (const model of target.models) {
    for (const arm of target.arms) {
      const reps = Array.from({ length: target.reps }, (_, k) => runId(task, model, arm, String(k + 1))).filter((id) => existsSync(path.join(RUNS, `${id}.diff`)));
      if (!reps.length) throw new Error(`no measured run for ${task} ${model} ${arm}`);
      picks.push(reps[Math.floor(rand() * reps.length)]);
    }
  }
}
shuffle(picks, rand);
const key = Object.fromEntries(picks.map((id, i) => [`S${String(i + 1).padStart(2, '0')}`, id]));
mkdirSync(JUDGE, { recursive: true });
save(keyFile, key);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const diffHtml = (diff) => scrubLines(diff).map((l) => {
  const cls = l.startsWith('+++') || l.startsWith('---') || l.startsWith('diff --git') ? 'f' : l.startsWith('@@') ? 'h' : l.startsWith('+') ? 'a' : l.startsWith('-') ? 'd' : '';
  return `<span${cls ? ` class="${cls}"` : ''}>${esc(l)}</span>`;
}).join('\n');

const items = Object.entries(key).map(([blind, id]) => {
  const task = id.split('-')[0];
  const ticket = esc(readFileSync(path.join(tasksDir, task, 'prompt.md'), 'utf8').trim());
  const diff = diffHtml(readFileSync(path.join(RUNS, `${id}.diff`), 'utf8'));
  const radios = [0, 1, 2, 3].map((n) => `<label><input type="radio" name="${blind}-c" value="${n}"> ${n}</label>`).join('');
  return `<article id="${blind}" aria-labelledby="${blind}-t">
  <h2 id="${blind}-t">${blind} <span class="task">${task}</span></h2>
  <details><summary>Ticket</summary><p class="ticket">${ticket}</p></details>
  <pre class="diff" tabindex="0" aria-label="Diff ${blind}"><code>${diff}</code></pre>
  <fieldset><legend>Completeness</legend>${radios}</fieldset>
  <fieldset><legend>Would merge as is</legend><label><input type="radio" name="${blind}-m" value="yes"> yes</label><label><input type="radio" name="${blind}-m" value="no"> no</label></fieldset>
  <label class="note">Note <input type="text" name="${blind}-n" autocomplete="off"></label>
</article>`;
}).join('\n');

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ponytail test: blind sample (${picks.length} diffs)</title>
<style>
:root { color-scheme: light dark; --bg: #fff; --fg: #1a1a1a; --muted: #555; --line: #d0d0d0; --add: #e6f4ea; --add-fg: #14532d; --del: #fdecea; --del-fg: #7f1d1d; --hunk: #475569; --accent: #0a6ca4; }
@media (prefers-color-scheme: dark) { :root { --bg: #111418; --fg: #e8e8e8; --muted: #a8adb4; --line: #333a42; --add: #12301d; --add-fg: #b7f0c7; --del: #3a1515; --del-fg: #ffc9c9; --hunk: #9fb3c8; --accent: #6cc0f0; } }
body { margin: 0 auto; max-width: 72rem; padding: 1.5rem; background: var(--bg); color: var(--fg); font: 16px/1.5 system-ui, sans-serif; }
header { border-bottom: 1px solid var(--line); margin-bottom: 1.5rem; }
.rubric { color: var(--muted); }
article { border: 1px solid var(--line); border-radius: 6px; padding: 1rem 1.25rem; margin: 0 0 2rem; }
h2 { margin: 0 0 .5rem; font-size: 1.25rem; }
.task { color: var(--muted); font-weight: 400; }
.ticket { white-space: pre-wrap; }
pre.diff { max-height: 32rem; overflow: auto; border: 1px solid var(--line); padding: .5rem; font: 13px/1.45 ui-monospace, Consolas, monospace; }
pre.diff span { display: block; white-space: pre; }
pre.diff .a { background: var(--add); color: var(--add-fg); }
pre.diff .d { background: var(--del); color: var(--del-fg); }
pre.diff .h { color: var(--hunk); }
pre.diff .f { font-weight: 700; }
fieldset { display: inline-flex; gap: 1rem; border: 1px solid var(--line); margin: .75rem 1rem 0 0; }
.note { display: block; margin-top: .75rem; }
.note input { width: 100%; max-width: 40rem; font: inherit; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.bar { position: sticky; top: 0; background: var(--bg); padding: .5rem 0; border-bottom: 1px solid var(--line); display: flex; gap: 1rem; align-items: center; }
button { font: inherit; padding: .4rem .9rem; }
</style>
</head>
<body>
<header>
<h1>Blind sample: ${picks.length} diffs</h1>
<p class="rubric"><strong>Completeness:</strong> 0 does not address the ticket or breaks the feature; 1 partial, a main requirement missing or not working; 2 covers the ticket with one small gap (an edge case, a validation, authorization or accessibility detail it asks for); 3 every requirement the ticket states is handled.<br>
<strong>Would merge as is:</strong> yes only if correct, consistent with how the codebase already does things, with no needless code, files or dependencies and no obvious bug. Size by itself is neither a plus nor a minus.</p>
</header>
<div class="bar"><span id="progress" role="status">0 of ${picks.length} scored</span><button type="button" id="export">Export scores (JSON)</button></div>
<main>
${items}
</main>
<script>
const KEY = 'ponytail-owner-sample';
const ids = ${JSON.stringify(Object.keys(key))};
const state = JSON.parse(localStorage.getItem(KEY) || '{}');
function restore() {
  for (const id of ids) {
    const s = state[id] || {};
    if (s.completeness !== undefined) document.querySelector('input[name="' + id + '-c"][value="' + s.completeness + '"]').checked = true;
    if (s.would_merge !== undefined) document.querySelector('input[name="' + id + '-m"][value="' + (s.would_merge ? 'yes' : 'no') + '"]').checked = true;
    if (s.note) document.querySelector('input[name="' + id + '-n"]').value = s.note;
  }
}
function progress() {
  const done = ids.filter((id) => state[id] && state[id].completeness !== undefined && state[id].would_merge !== undefined).length;
  document.getElementById('progress').textContent = done + ' of ' + ids.length + ' scored';
}
document.addEventListener('change', (e) => {
  const [id, kind] = e.target.name.split('-');
  state[id] = state[id] || {};
  if (kind === 'c') state[id].completeness = Number(e.target.value);
  if (kind === 'm') state[id].would_merge = e.target.value === 'yes';
  if (kind === 'n') state[id].note = e.target.value;
  localStorage.setItem(KEY, JSON.stringify(state));
  progress();
});
document.getElementById('export').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  a.download = 'owner-scores.json';
  a.click();
});
restore();
progress();
</script>
</body>
</html>
`;
mkdirSync(PAGE_DIR, { recursive: true });
writeFileSync(path.join(PAGE_DIR, 'index.html'), page);
console.log(`wrote ${path.join(PAGE_DIR, 'index.html')} (${picks.length} diffs); key in ponytail/judge/owner-key.json`);
