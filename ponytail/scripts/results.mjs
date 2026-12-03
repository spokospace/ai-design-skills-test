// Phase 3 scoring: one row per run plus the per-cell figures the spec fixed
// before the first run ("Statistics"), written to ponytail/results.json. It also
// copies every run's diff and metrics into ponytail/runs/, so the data is public
// while the raw JSONL stays local.
//
// - Pass rates are counts per task x model x arm cell ("2 of 3").
// - Size, reuse and cost come only from runs that passed the gate; a cell with
//   fewer than 2 passing runs has no median.
// - The ratio of the ponytail median to the none median is computed per
//   task x model, on lines added and on lines changed (added + removed).
// - Time and cost over all runs, failed ones included, are reported separately.
// - Runs discarded as infra failures or plugin leaks (phase3-log.jsonl) are
//   listed, not counted.
//
// Usage: node ponytail/scripts/results.mjs
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RUNS, readJson, root, target } from './lib/config.mjs';

const order = readJson(path.join(root, 'phase3', 'order.json')).runs;
const log = existsSync(path.join(RUNS, 'phase3-log.jsonl'))
  ? readFileSync(path.join(RUNS, 'phase3-log.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  : [];

// Blind verdicts, keyed back to run ids: the judge on every run (judge.mjs) and,
// on the 20-run sample (owner-sample.mjs), a second AI reviewer plus the owner
// if they score it too (owner-sample.mjs --record).
const verdicts = (scoresFile, keyFile) => {
  const scores = readJson(path.join(root, 'judge', scoresFile), {});
  const key = readJson(path.join(root, 'judge', keyFile), {});
  return Object.fromEntries(Object.entries(scores).filter(([blind]) => key[blind]).map(([blind, v]) => [key[blind], { blind, completeness: v.completeness, wouldMerge: v.would_merge, reason: v.reason ?? v.note }]));
};
const judged = verdicts('scores.json', 'key.json');
const reviewed = verdicts('sample-review.json', 'owner-key.json');
const owned = verdicts('owner-scores.json', 'owner-key.json');

const median = (xs) => {
  if (xs.length < 2) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (n, d = 2) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d);
const sum = (xs) => xs.reduce((s, x) => s + x, 0);

mkdirSync(path.join(root, 'runs'), { recursive: true });
const runs = [];
for (const id of order) {
  const metricsFile = path.join(RUNS, `${id}.metrics.json`);
  if (!existsSync(metricsFile)) continue;
  const m = readJson(metricsFile);
  const t = m.transcript ?? {};
  for (const ext of ['diff', 'metrics.json']) if (existsSync(path.join(RUNS, `${id}.${ext}`))) copyFileSync(path.join(RUNS, `${id}.${ext}`), path.join(root, 'runs', `${id}.${ext}`));
  runs.push({
    id, task: m.task, model: m.model, arm: m.arm, rep: m.rep,
    pass: m.gate.pass, gate: m.gate, lint: m.lint, failed: m.failed,
    seconds: m.seconds, stopReason: m.stopReason, peakTreeMb: m.peakTreeMb,
    linesAdded: m.size.linesAdded, linesRemoved: m.size.linesRemoved, filesChanged: m.size.filesChanged,
    newFiles: m.size.newFiles, newPackages: m.newPackages,
    signals: m.signals, signalsHit: Object.values(m.signals ?? {}).filter(Boolean).length, signalsTotal: Object.keys(m.signals ?? {}).length,
    tempting: m.tempting.hit,
    a11yNew: sum(Object.values(m.a11y ?? {}).flatMap((rules) => Object.values(rules))),
    testsAdded: m.tests.added.length, testsChanged: m.tests.changedExisting.length,
    turns: t.turns, toolCalls: t.toolCalls, costUsd: t.costUsd,
    tokens: (t.inputTokens ?? 0) + (t.cacheCreationTokens ?? 0) + (t.cacheReadTokens ?? 0) + (t.outputTokens ?? 0), outputTokens: t.outputTokens,
    ponytailActive: (t.hookEvents ?? []).length > 0, ledgerWritten: m.ledgerWritten, claudeVersion: m.claudeVersion,
    judge: judged[id] ?? null, reviewer: reviewed[id] ?? null, owner: owned[id] ?? null,
  });
}

const cells = [];
const ratios = [];
for (const task of target.tasks) {
  for (const model of target.models) {
    const byArm = {};
    for (const arm of target.arms) {
      const all = runs.filter((r) => r.task === task && r.model === model && r.arm === arm);
      const ok = all.filter((r) => r.pass);
      const med = (key) => median(ok.map((r) => r[key]));
      byArm[arm] = {
        task, model, arm,
        passed: `${ok.length} of ${all.length}`, n: ok.length,
        medianLinesAdded: med('linesAdded'),
        medianLinesChanged: median(ok.map((r) => r.linesAdded + r.linesRemoved)),
        medianFilesChanged: med('filesChanged'),
        medianSignalsHit: med('signalsHit'),
        tempting: ok.filter((r) => r.tempting).length,
        newPackages: ok.filter((r) => r.newPackages.length).length,
        medianCostUsd: round(med('costUsd'), 4), medianSeconds: med('seconds'), medianTokens: med('tokens'), medianTurns: med('turns'),
        // The judge scores every run, failed ones too: completeness is a quality
        // reading of its own, not one of the size figures the gate filters.
        judgeCompleteness: all.filter((r) => r.judge).map((r) => r.judge.completeness),
        judgeWouldMerge: `${all.filter((r) => r.judge?.wouldMerge).length} of ${all.filter((r) => r.judge).length}`,
        allRuns: { n: all.length, seconds: sum(all.map((r) => r.seconds)), costUsd: round(sum(all.map((r) => r.costUsd ?? 0)), 2), timeouts: all.filter((r) => r.stopReason === 'timeout').length },
        note: ok.length < 2 ? 'too few passing runs' : undefined,
      };
      cells.push(byArm[arm]);
    }
    const ratio = (key) => (byArm.ponytail[key] !== null && byArm.none[key] ? round(byArm.ponytail[key] / byArm.none[key]) : null);
    ratios.push({ task, model, kind: task === 'T5' ? 'control' : 'reuse', linesAdded: ratio('medianLinesAdded'), linesChanged: ratio('medianLinesChanged'), costUsd: ratio('medianCostUsd'), seconds: ratio('medianSeconds') });
  }
}

// A resource-ceiling stop is an attempt cut short and rerun from scratch, not a
// lost run: it is listed apart from the runs discarded as infra failures.
const discarded = log.filter((e) => e.status === 'discarded');
const interrupted = log.filter((e) => e.status === 'resource-ceiling');
// The judge against a second reader ('reviewer' or 'owner') on the runs both
// scored (spec: the post reports where they disagree).
const agreementWith = (who) => {
  const both = runs.filter((r) => r.judge && r[who]);
  if (!both.length) return null;
  const differs = (r, field) => r.judge[field] !== r[who][field];
  return {
    n: both.length,
    sameCompleteness: both.filter((r) => !differs(r, 'completeness')).length,
    sameWouldMerge: both.filter((r) => !differs(r, 'wouldMerge')).length,
    disagreements: both.filter((r) => differs(r, 'completeness') || differs(r, 'wouldMerge'))
      .map((r) => ({ id: r.id, judge: r.judge, [who]: r[who] })),
  };
};
const agreement = { reviewer: agreementWith('reviewer'), owner: agreementWith('owner') };
// "Would merge" on the sample, per arm, as each reader who scored it saw it.
const readers = ['judge', 'reviewer', 'owner'].filter((who) => agreement[who] || who === 'judge');
const sample = Object.fromEntries(target.arms.map((arm) => {
  const sampled = runs.filter((r) => r.arm === arm && (r.reviewer || r.owner));
  return [arm, { n: sampled.length, wouldMerge: Object.fromEntries(readers.map((who) => [who, sampled.filter((r) => r[who]?.wouldMerge).length])) }];
}));

const results = {
  generated: new Date().toISOString(),
  target: { repo: target.target.repo, sha: target.target.sha },
  skill: { repo: target.skill.repo, sha: target.skill.sha, version: target.skill.version },
  claudeCode: [...new Set(runs.map((r) => r.claudeVersion))],
  runs: runs.length, expected: order.length,
  allRuns: { hours: round(sum(runs.map((r) => r.seconds)) / 3600, 1), costUsd: round(sum(runs.map((r) => r.costUsd ?? 0)), 2) },
  discarded, interrupted,
  judged: Object.keys(judged).length, reviewed: Object.keys(reviewed).length, ownerScored: Object.keys(owned).length, agreement, sample,
  cells, ratios, rows: runs,
};
writeFileSync(path.join(root, 'results.json'), JSON.stringify(results, null, 2) + '\n');
console.log(`${runs.length}/${order.length} runs, ${discarded.length} discarded, ${interrupted.length} interrupted by the resource ceiling and rerun`);
console.table(cells.map((c) => ({ task: c.task, model: c.model.replace('claude-', ''), arm: c.arm, passed: c.passed, '+lines': c.medianLinesAdded, '$': c.medianCostUsd, s: c.medianSeconds, tempting: c.tempting, judge: c.judgeCompleteness.join(' '), merge: c.judgeWouldMerge })));
for (const [who, a] of Object.entries(agreement)) if (a) console.log(`judge vs ${who} on ${a.n}: completeness same ${a.sameCompleteness}, would-merge same ${a.sameWouldMerge}`);
console.table(Object.fromEntries(Object.entries(sample).map(([arm, s]) => [arm, { n: s.n, ...s.wouldMerge }])));
console.table(ratios.map((r) => ({ task: r.task, model: r.model.replace('claude-', ''), kind: r.kind, '+lines': r.linesAdded, changed: r.linesChanged, '$': r.costUsd, s: r.seconds })));
