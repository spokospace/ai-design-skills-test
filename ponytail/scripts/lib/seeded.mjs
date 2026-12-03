// Seeded shuffling and blinding shared by phase3.mjs (run order), judge.mjs and
// owner-sample.mjs (blind ids). Changing either function reshuffles every
// order and blind id derived from it, so both stay as they were when the runs
// were made.

// mulberry32: a small seeded PRNG, so an order can be rebuilt from its seed.
export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates in place, drawing from `rand`.
export function shuffle(items, rand) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

// Words that would tell a blind reviewer which arm or model wrote a diff.
export const TELLS = /ponytail|claude|opus|sonnet|anthropic/i;

// The diff's lines without the ones that name the tool or the model.
export const scrubLines = (diff) => diff.split('\n').filter((l) => !TELLS.test(l));
