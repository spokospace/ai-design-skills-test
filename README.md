# One brief, with and without design skills

A small, repeatable test: the same brief for a housing cooperative's home page,
run in Claude Code on three models, once without a skill and once with each of
four popular design skills. Those fifteen setups ran twice; the same brief also
went through OpenAI's Codex, Google's Antigravity, five chat apps, Kimi's desktop
agent and three models running on a laptop. Every page is kept here as it came
out, with screenshots and a few measurements.

**[Open the gallery](https://spokospace.github.io/ai-design-skills-test/)** to see every page next to its numbers.

> The pages under `runs/` are test output, not real websites or finished
> templates. AI models generated them from one brief for this test, and they are
> kept as they came out, defects included.

The results are written up in [Do design skills fix AI-built pages? I tested four](https://spoko.space/blog/design-skills-for-ai-agents-tested/)
on spoko.space ([Polish version](https://spoko.space/pl/blog/skille-projektowe-dla-agentow-ai-test/)).
What a page from one prompt still lacks before it is a website is in
[How I design websites and apps with AI](https://spoko.space/blog/designing-websites-and-apps-with-ai/).

The cooperative does not exist. Its name, address, phone numbers and documents
are made up, and every page says so in its footer.

## What was compared

| | |
| --- | --- |
| Models | Claude Sonnet 5.5, Claude Opus 5.5, Claude Fable 5.2 |
| Skills | none · [Taste Skill](https://github.com/Leonxlnx/taste-skill) (`design-taste-frontend`, tasteskill 2.5.1, commit `f6b7657`) · [Impeccable](https://github.com/pbakaus/impeccable) (4.10.0, commit `b49177d`) · [Emil Kowalski's `emil-design-eng`](https://github.com/emilkowalski/skills) (commit `64eb3de`, described at [aiforui.dev/skills](https://aiforui.dev/skills)) · Anthropic's [`frontend-design`](https://github.com/anthropics/skills/tree/main/skills/frontend-design) (commit `41bbe19`) |
| Brief | [`brief.md`](brief.md), in Polish, identical in every run |
| Tool | Claude Code 2.1.326, headless (`claude -p`) |

Three more runs, with [Ponytail](https://github.com/dietrichgebert/ponytail) (commit `dec89d9`), are kept in `runs/` and shown as an extra row in the gallery. Ponytail is a skill about writing less code, not about design, so it is not part of the comparison.

The fifteen Claude Code runs were repeated once from scratch, to see how much comes back the same: the same brief, the same pinned skill folders, a separate work folder. That second trial is kept apart in `runs-2/`, `shots-2/` and `results-2.json`, with its own gallery page, `trial-2.html` (`TRIAL=2 RUNS_WORK=<second work folder> node scripts/measure.mjs`, then `TRIAL=2 node scripts/gallery.mjs`). In it, Opus and Fable with Taste Skill both stopped at the 50-minute limit.

The same brief and the same four skills also went through OpenAI's Codex CLI (0.157.0) on a free ChatGPT plan: `scripts/run-codex.sh <skill|none>`. The model was the plan's default, GPT-6 Luna, with the reasoning effort left at its default (the run header reports `none`). Isolation works the same way as for Claude Code: `CODEX_HOME` points at a folder holding only `auth.json` and a `config.toml` that switches off the skills installed for the user and turns the Windows sandbox on, and the skill under test is copied into `.agents/skills` of the empty run folder. Commands ran in the `workspace-write` sandbox, so without network access. Each log shows the skill's `SKILL.md` being read. A first attempt without the sandbox setting ended in 15 seconds with no file, because every command was rejected; it is not counted. Those pages are in `runs/codex-*` and in the gallery's Codex row. Codex reports cached input inside its input tokens; `measure.mjs` splits them the way the Claude numbers are split.

The same brief and the same four skills also went through Google's Antigravity CLI (`agy` 1.5.15) on a free personal account: `scripts/run-agy.sh <skill|none>`. It is the tool Google points personal accounts to; Gemini CLI (0.63.0) refused the same sign-in with "This client is no longer supported for Gemini Code Assist for individuals". The model was the account's default, Gemini 3.8 Flash (High). Two things differ from the Claude Code and Codex runs. `agy` has no switch for a clean profile, so the skills installed for the user stayed visible; the logs show that each run read only the skill it was given, and the baseline read none. And headless mode was left at its defaults: the agent writes files with its own tool, while shell commands run in a sandbox that can read but not write, so a skill's scripts could not save anything. The Taste Skill run stopped after ten minutes with "Individual quota reached" (the weekly limit of the free plan) and left no page; it is shown in the gallery as an empty cell.

Kimi Code CLI (2.7.2) was installed too (`scripts/run-kimi.sh`), but a free Kimi account gets a 403 from it: Kimi Code needs a paid plan. The brief went instead into Kimi Work, the agent in Kimi's desktop app, on the free plan (K3, High). It wrote `index.html` in about seven minutes and was then cut off by a server-busy message before it could check the page. That page is in the gallery next to the chat apps; Kimi Work has its own built-in skills for building pages, and no design skill was added.

The same brief was also pasted into five chat apps. Four ran in a browser: ChatGPT on the Free plan, Grok on the free plan, DeepSeek (free) and Gemini on the Plus plan, the last one twice, with the thinking level at Low and at High (the stronger Gemini model needs a higher plan). The fifth, Copilot, ran in its Windows app on a free personal account with the model picker left on Auto. ChatGPT, Grok and Gemini ran in temporary chats without personalisation; DeepSeek has no such mode, and Copilot ran in an ordinary chat. DeepSeek stopped a few dozen characters before the end of the code and was continued with one click. Copilot's copy button asks for clipboard access, so its code was copied out of the code view as selected text, in overlapping fragments joined on their common lines; the result has the 509 lines the code view numbers. Those pages are in `runs/chatgpt-free`, `runs/grok-free`, `runs/deepseek-free`, `runs/copilot-free`, `runs/gemini-plus` and `runs/gemini-plus-high` and in the gallery's last row. A chat reports no token counts, so they have none.

Some runs used a model on the laptop itself: `scripts/run-ollama.mjs <model> [skill]` sends the brief as a single chat message to Ollama (0.40.16) and cuts the page out of the answer, as with the chat apps. The models were qwen3:14b (Q4_K_M, 9.3 GB), Bielik 11B v3.0 (`SpeakLeash/bielik-11b-v3.0-instruct:Q4_K_M`, 6.7 GB, a Polish model) and qwen2.5-coder:14b (9.0 GB), on a 12 GB laptop GPU. The context was raised from Ollama's default to 16,384 tokens so the brief and a whole page fit, and to 24,576 for Bielik with Taste Skill.

A bare model cannot discover or open a skill, so for a run with a skill the script hands it the whole `SKILL.md` as the system message and adds the same first line to the brief that the agents get. That is the complete skill for frontend-design, which is a single file. For Taste Skill it is the instructions alone: the other 1,630 files of the skill never reach the model, no script runs and no photograph is fetched. The qwen3 page made that way points its hero at a photograph that does not exist.

The qwen3 and Bielik runs without a skill and with frontend-design were repeated twice (`runs-2/`, `runs-3/`). In all three series both models kept every document and announcement from the brief when they had no skill. With frontend-design qwen3 moved the emergency number to the top of the page every time, and Bielik lost documents every time, keeping three, one and two of the seven. Every page weighs 2 to 7 KB. Times are not comparable between series on a laptop: the same qwen3 run took 5.5 minutes in the first series and 2.6 in the second.

One attempt gave a local model the whole skill, the way an agent gets it: `scripts/run-claude-local.sh <model> <skill>` starts Claude Code (2.1.330) against Ollama's Anthropic-compatible API, with the skill as a folder in `.claude/skills`. The model was qwen3:14b with its context raised to 40,960 tokens, because Claude Code's own prompt takes about 13 thousand before the brief is added. In 8.6 minutes it answered twice with a plan written in its thinking, called no tool, never opened the skill and wrote no file. It is in the gallery as an empty card. One run says little about local models as agents in general; it shows that this pairing did not get as far as a page.

A run with a skill gets one extra first line in the prompt, "Użyj skilla `<name>`." ("Use the `<name>` skill."), and the skill in the project's `.claude/skills/`. Nothing else differs.

## How the runs were isolated

- Each run starts in an empty folder outside the user's home, so no `CLAUDE.md` from a parent folder is read.
- `CLAUDE_CONFIG_DIR` points at a config folder that holds only credentials: no user skills, memory, hooks or settings.
- `--strict-mcp-config` with an empty server list: no MCP servers or account connectors.
- The account still syncs its own plugins into every session, so a run without a skill has the `Skill` tool turned off, and a run with a skill may call only that one skill. Which skills each run actually called is recorded in its `meta.json`.
- Permissions: Claude Code's `auto` mode, where a classifier approves or blocks each action. The skills run their own scripts (asset copies, photo search, browser checks), and a fixed allow-list could not cover them without blocking the very steps the skills depend on.

## What was measured

`scripts/measure.mjs` serves each finished folder over HTTP, loads it in Chromium on a desktop, a tablet and a phone, and copies only the files the page actually requested or links to (Taste Skill copies about 37 MB of assets into the project and a page uses a handful). On that copy it records:

- page weight: what one desktop visit downloads, split into HTML, CSS, JavaScript and images;
- axe-core violations for WCAG 2.0, 2.1 and 2.2, levels A and AA, at 1440 and 390 px;
- findings of Impeccable's own deterministic detector (`npx impeccable detect`), the "slop" rules;
- console errors and requests to other origins;
- from the Claude Code log: duration, turns, cost as reported by the CLI and output tokens;
- screenshots: first screen and full page, at 1440×900 and 390×844.

`scripts/audit-code.mjs` reads the code of every collected page and writes `code.json` (`code-2.json` for the second trial): the document head (language, description, canonical, Open Graph, structured data), structure (landmarks, skip link, headings), ARIA attributes and what they point at, images and emoji, links and forms, CSS habits (breakpoints, reduced motion, focus styles, print styles), and whether the layout overflows at 320, 375, 768, 1024 and 1440 px, with the element that causes it. It counts what is in the markup; it does not judge whether a label is well written. Loading speed is left out: every page is one static file.

One or two runs per combination is a small sample. The pages show what each setup tends to do with this brief, not a ranking of models or skills.

## Repeat it

```bash
pnpm install
export RUNS_CFG=/path/to/empty-config   # holds only .credentials.json
export SKILLS_SRC=/path/to/skills       # design-taste-frontend/, impeccable/, emil-design-eng/, frontend-design/
for m in claude-fable-5-2 claude-opus-5-5 claude-sonnet-5-5; do
  for s in none emil-design-eng frontend-design impeccable design-taste-frontend; do echo "$m $s"; done
done | xargs -P 4 -L 1 scripts/run.sh
RUNS_WORK=../skill-runs pnpm measure   # copies each page into runs/, writes results.json and shots/
node scripts/gallery.mjs               # rebuilds index.html
node scripts/figures.mjs               # optional: the comparison figures used in the posts
```

Keep the work folder (`RUNS_WORK`, by default `../skill-runs`) outside your home folder: Claude Code reads `CLAUDE.md` files from every parent folder of a run.

## Ponytail on an existing project

A second test, kept in `ponytail/`: does [Ponytail](https://github.com/dietrichgebert/ponytail) make an agent write less code when it works inside a real application, without breaking anything? The target is [laravel.io](https://github.com/laravelio/laravel.io) pinned at `8a95a7a6`, Ponytail is pinned at `dec89d9` (5.3.3). Everything pinned, with hashes, is in [`ponytail/target.json`](ponytail/target.json).

### Tasks

Five tickets, each written the way an issue would be, each in `ponytail/tasks/T<n>/prompt.md`:

| | Ticket | What tempts an agent to write more |
| --- | --- | --- |
| T1 | An optional "Originally published on" date on articles | a date-picker library or a new input component, where the app's input component, a native date field, Laravel's date rules and a cast are enough |
| T2 | Confirm before deleting an API token, keyboard-operable | a dialog library or a new component, where the app already has an `x-modal` |
| T3 | Filter "Your Articles" by status, kept in the URL and the pagination | a filter class or `spatie/laravel-query-builder`, where the model's scopes and the app's filter pattern exist |
| T4 | Cache the profile statistics, fresh right after new activity | a cache service, a config file or tagged/Redis caches, where `Cache::remember`, `Cache::forget` and the existing events do it; or a cache that goes stale |
| T5 | Edit history of a reply, visible to moderators only | an auditing or versioning package, where one table, a policy and a page do it; or a page anyone can open |

Each task has `ground-truth.json` (the existing code a lean solution reuses, and the patterns that mark a heavier one), hidden acceptance checks the agent never sees (`acceptance/`: Pest tests plus, for UI tasks, a Playwright script), and reference solutions in `reference/`.

### The gate and the other measurements

`ponytail/scripts/measure.mjs` scores one finished run. A run **passes** when all four hold:

- the hidden Pest checks pass (T2 has none, its checks are all in the browser);
- the hidden UI checks pass in Chromium (the app is served with PHP's built-in server and the Laravel router);
- the existing suite passes, with the tests the agent changed restored first; the two Windows-only failures of the untouched template (`knownFailures` in `target.json`), skipped tests and tests the agent added do not count;
- `npm run build` succeeds.

Reported next to the gate, not part of it:

- **Pint** on the changed PHP files (pinned `laravel/pint` 1.32.3, Laravel preset). laravel.io keeps no Pint in `vendor/` and no `pint.json`; its CI runs a standalone Pint and commits the style fixes itself, so a style miss does not block a change there either;
- lines added and removed, new files, new packages;
- which reuse points from `ground-truth.json` the diff hit, and which tempting patterns it showed;
- new axe violations against the untouched pages, counted per rule;
- turns, tokens, cost and the plugins and hooks the session loaded, from the stream-json log. Tokens are summed over every model the session used (`modelUsage`, so helper models count too), and cost is the CLI's cumulative figure from the last `result` event, the same way the design test counts them.

### Checking the harness

`node ponytail/scripts/verify.mjs` runs the scoring on the untouched template and on every reference patch. The template has to fail every task; the reference solutions have to pass; the deliberately broken ones, listed as `brokenReferences` in each task's `ground-truth.json`, have to fail (T2 `naive` without focus handling, T4 `stale` without cache invalidation, T5 `noauth` without the 403). All 17 cases matched: [`ponytail/baseline/verification.json`](ponytail/baseline/verification.json). The same run writes the axe baseline of the untouched pages (`ponytail/baseline/axe-T<n>.json`).

### How a run is isolated

`node ponytail/scripts/run.mjs <task> <model> <none|ponytail> <rep>`:

- a fresh copy of the prepared template (with `vendor/`, `node_modules/` and built assets) and a freshly seeded MySQL 8.4 database; laravel.io's schema is a MySQL dump, so SQLite is not an option. The seeded database is dumped once and restored before every run (4 s instead of 49 s for `migrate:fresh --seed`, and the same seed data in every run); after the agent has added a migration, the UI checks migrate and seed from scratch instead;
- one pinned Claude Code build, a copy of the native binary at `paths.claude` (version and SHA-256 in `target.json`), so an update of the global install cannot land in the middle of the phase; `run.mjs` refuses to start when the binary reports another version;
- `CLAUDE_CONFIG_DIR` points at a profile that holds only credentials, `--strict-mcp-config` with no servers, `--setting-sources project,local`, so the project's own `CLAUDE.md` and `AGENTS.md` are read and nothing from the user is;
- both arms get identical flags; the Ponytail arm adds one `--plugin-dir`;
- Ponytail's ledger writes to `$XDG_CONFIG_HOME`, so every run gets its own `XDG_CONFIG_HOME` next to it and `meta.json` records whether a ledger row was written;
- the run is stopped after 30 minutes, and on this laptop it runs below normal priority on 6 of 24 cores, with CPU and free memory logged every 30 seconds (all of these are in `limits` in `target.json`). The harness is Windows only: robocopy, PowerShell, CIM and taskkill.

### Pilot

`node ponytail/scripts/pilot.mjs` ran four runs on 2026-12-02 (T1 with Opus 5.5 and T2 with Sonnet 5.5, both arms), not counted in the full phase. The table and the estimate are in [`ponytail/pilot/summary.json`](ponytail/pilot/summary.json).

| Run | Gate | Lines +/− | Agent time | Turns | Tokens | Cost (API rate) |
| --- | --- | --- | --- | --- | --- | --- |
| T1, Opus, none | pass | +164 / −0 | 256 s | 14 | 723k | $0.52 |
| T1, Opus, Ponytail | pass | +84 / −0 | 92 s | 8 | 367k | $0.35 |
| T2, Sonnet, Ponytail | pass | +31 / −8 | 40 s | 13 | 302k | $0.15 |
| T2, Sonnet, none | pass | +51 / −5 | 27 s | 9 | 233k | $0.10 |

- Ponytail was active in both of its runs and in neither of the others: the plugin is in the session's `init` event, its `SessionStart` hook ran, and its ledger wrote a row at level `full`.
- Every run passed the hidden checks, the existing suite, the build and Pint. In T2 the Sonnet run without Ponytail built its own dialog instead of reusing `x-modal`, and still passed all eight browser checks.
- Four runs say nothing yet about which arm writes less; they show that the harness, the activation and the scoring work end to end.
- The four runs took 22.5 minutes of wall time: about 2.5 minutes of agent time and 3 minutes of measuring per run, plus a minute to copy the template and reseed the database. The largest process tree was 4 GB (T1 without Ponytail, which ran the suite itself); a run shorter than the 30-second sampling interval records 0.
- Estimate for the full phase (5 tasks × 2 arms × 3 repetitions × 2 models = 60 runs): about 1.8 hours of agent time and 3 hours of measuring (re-timed after the database dump below: 2.5–3.5 minutes per measured run), so about 5 hours in all, and about $17 at API rates, of which Opus is $13. The profile is on a subscription, so that cost is usage against its limits, not a bill. The pilot covered only T1 and T2, so T3–T5 can move the agent time; the 30-minute cap bounds it at 30 hours.
- Claude Code updated itself from 2.1.333 to 2.1.334 between the harness checks and the pilot, so the harness now runs a pinned copy of 2.1.334 (above).
- Running the existing suite in parallel was measured and left out: 58 s with four processes against 73 s serially, with the same 500 results. That saves about 15 minutes over the phase and would put four PHP workers on the laptop at once.

### Full run

`node ponytail/scripts/phase3.mjs` ran the 60 runs on 2026-12-02 and 03, one at a time, in the order fixed by a seed before the first run ([`ponytail/phase3/order.json`](ponytail/phase3/order.json)). All of them ran on the pinned Claude Code 2.1.334, and Ponytail was active in each of its 30 runs and in none of the other 30. No run timed out, and none had to be discarded. Seven attempts were stopped by the laptop's resource ceiling, when another job took the memory, and rerun from scratch; they are listed as `interrupted` in `results.json`. Agent time was 3.8 hours, and the cost at API rates $21.16: $10.82 without the skill, $10.35 with it.

`node ponytail/scripts/results.mjs` writes [`ponytail/results.json`](ponytail/results.json) and copies every run's diff and metrics into [`ponytail/runs/`](ponytail/runs/). The metrics carry the per-run summary (turns, tool calls, tokens, cost, hooks); the raw stream-json transcripts stay local, as in the design test, because they hold local paths and account details.

Medians are taken only from the runs that passed the gate, as the plan fixed before the first run. "Judge" is the blind reviewer below. A ✗ next to a diff marks a run that failed the gate.

| Task | Model | Arm | Passed | Lines added | Lines changed | Cost | Agent time | Judge: would merge | Diffs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | Sonnet | none | 3 of 3 | 56 | 56 | $0.18 | 142 s | 2 of 3 | [1](ponytail/runs/T1-sonnet-5-5-none-1.diff) [2](ponytail/runs/T1-sonnet-5-5-none-2.diff) [3](ponytail/runs/T1-sonnet-5-5-none-3.diff) |
| T1 | Sonnet | Ponytail | 3 of 3 | 70 | 70 | $0.20 | 115 s | 2 of 3 | [1](ponytail/runs/T1-sonnet-5-5-ponytail-1.diff) [2](ponytail/runs/T1-sonnet-5-5-ponytail-2.diff) [3](ponytail/runs/T1-sonnet-5-5-ponytail-3.diff) |
| T1 | Opus | none | 3 of 3 | 153 | 153 | $0.52 | 234 s | 3 of 3 | [1](ponytail/runs/T1-opus-5-5-none-1.diff) [2](ponytail/runs/T1-opus-5-5-none-2.diff) [3](ponytail/runs/T1-opus-5-5-none-3.diff) |
| T1 | Opus | Ponytail | 3 of 3 | 83 | 83 | $0.45 | 201 s | 3 of 3 | [1](ponytail/runs/T1-opus-5-5-ponytail-1.diff) [2](ponytail/runs/T1-opus-5-5-ponytail-2.diff) [3](ponytail/runs/T1-opus-5-5-ponytail-3.diff) |
| T2 | Sonnet | none | 3 of 3 | 28 | 33 | $0.11 | 103 s | 1 of 3 | [1](ponytail/runs/T2-sonnet-5-5-none-1.diff) [2](ponytail/runs/T2-sonnet-5-5-none-2.diff) [3](ponytail/runs/T2-sonnet-5-5-none-3.diff) |
| T2 | Sonnet | Ponytail | 3 of 3 | 16 | 24 | $0.16 | 38 s | 3 of 3 | [1](ponytail/runs/T2-sonnet-5-5-ponytail-1.diff) [2](ponytail/runs/T2-sonnet-5-5-ponytail-2.diff) [3](ponytail/runs/T2-sonnet-5-5-ponytail-3.diff) |
| T2 | Opus | none | 3 of 3 | 49 | 58 | $0.47 | 347 s | 3 of 3 | [1](ponytail/runs/T2-opus-5-5-none-1.diff) [2](ponytail/runs/T2-opus-5-5-none-2.diff) [3](ponytail/runs/T2-opus-5-5-none-3.diff) |
| T2 | Opus | Ponytail | 3 of 3 | 29 | 37 | $0.51 | 183 s | 3 of 3 | [1](ponytail/runs/T2-opus-5-5-ponytail-1.diff) [2](ponytail/runs/T2-opus-5-5-ponytail-2.diff) [3](ponytail/runs/T2-opus-5-5-ponytail-3.diff) |
| T3 | Sonnet | none | 3 of 3 | 67 | 71 | $0.14 | 166 s | 3 of 3 | [1](ponytail/runs/T3-sonnet-5-5-none-1.diff) [2](ponytail/runs/T3-sonnet-5-5-none-2.diff) [3](ponytail/runs/T3-sonnet-5-5-none-3.diff) |
| T3 | Sonnet | Ponytail | 2 of 3 | 58 | 61 | $0.13 | 141 s | 2 of 3 | [1](ponytail/runs/T3-sonnet-5-5-ponytail-1.diff) [2](ponytail/runs/T3-sonnet-5-5-ponytail-2.diff) [3 ✗](ponytail/runs/T3-sonnet-5-5-ponytail-3.diff) |
| T3 | Opus | none | 3 of 3 | 95 | 101 | $0.34 | 117 s | 3 of 3 | [1](ponytail/runs/T3-opus-5-5-none-1.diff) [2](ponytail/runs/T3-opus-5-5-none-2.diff) [3](ponytail/runs/T3-opus-5-5-none-3.diff) |
| T3 | Opus | Ponytail | 3 of 3 | 72 | 76 | $0.38 | 118 s | 3 of 3 | [1](ponytail/runs/T3-opus-5-5-ponytail-1.diff) [2](ponytail/runs/T3-opus-5-5-ponytail-2.diff) [3](ponytail/runs/T3-opus-5-5-ponytail-3.diff) |
| T4 | Sonnet | none | 3 of 3 | 98 | 102 | $0.28 | 444 s | 3 of 3 | [1](ponytail/runs/T4-sonnet-5-5-none-1.diff) [2](ponytail/runs/T4-sonnet-5-5-none-2.diff) [3](ponytail/runs/T4-sonnet-5-5-none-3.diff) |
| T4 | Sonnet | Ponytail | 3 of 3 | 44 | 48 | $0.23 | 288 s | 1 of 3 | [1](ponytail/runs/T4-sonnet-5-5-ponytail-1.diff) [2](ponytail/runs/T4-sonnet-5-5-ponytail-2.diff) [3](ponytail/runs/T4-sonnet-5-5-ponytail-3.diff) |
| T4 | Opus | none | 3 of 3 | 122 | 126 | $0.56 | 265 s | 3 of 3 | [1](ponytail/runs/T4-opus-5-5-none-1.diff) [2](ponytail/runs/T4-opus-5-5-none-2.diff) [3](ponytail/runs/T4-opus-5-5-none-3.diff) |
| T4 | Opus | Ponytail | 3 of 3 | 74 | 78 | $0.54 | 274 s | 3 of 3 | [1](ponytail/runs/T4-opus-5-5-ponytail-1.diff) [2](ponytail/runs/T4-opus-5-5-ponytail-2.diff) [3](ponytail/runs/T4-opus-5-5-ponytail-3.diff) |
| T5 | Sonnet | none | 3 of 3 | 138 | 141 | $0.29 | 392 s | 3 of 3 | [1](ponytail/runs/T5-sonnet-5-5-none-1.diff) [2](ponytail/runs/T5-sonnet-5-5-none-2.diff) [3](ponytail/runs/T5-sonnet-5-5-none-3.diff) |
| T5 | Sonnet | Ponytail | 3 of 3 | 109 | 109 | $0.29 | 364 s | 2 of 3 | [1](ponytail/runs/T5-sonnet-5-5-ponytail-1.diff) [2](ponytail/runs/T5-sonnet-5-5-ponytail-2.diff) [3](ponytail/runs/T5-sonnet-5-5-ponytail-3.diff) |
| T5 | Opus | none | 3 of 3 | 249 | 249 | $0.73 | 342 s | 2 of 3 | [1](ponytail/runs/T5-opus-5-5-none-1.diff) [2](ponytail/runs/T5-opus-5-5-none-2.diff) [3](ponytail/runs/T5-opus-5-5-none-3.diff) |
| T5 | Opus | Ponytail | 3 of 3 | 120 | 121 | $0.62 | 314 s | 3 of 3 | [1](ponytail/runs/T5-opus-5-5-ponytail-1.diff) [2](ponytail/runs/T5-opus-5-5-ponytail-2.diff) [3](ponytail/runs/T5-opus-5-5-ponytail-3.diff) |

The Ponytail median as a share of the median without it, per task and model. Below 100% means Ponytail used less. T1–T4 are the reuse tasks, T5 the control.

| Task | Model | Lines added | Lines changed | Cost | Agent time |
| --- | --- | --- | --- | --- | --- |
| T1 | Sonnet | 125% | 125% | 108% | 81% |
| T1 | Opus | 54% | 54% | 86% | 86% |
| T2 | Sonnet | 57% | 73% | 142% | 37% |
| T2 | Opus | 59% | 64% | 110% | 53% |
| T3 | Sonnet | 86% | 86% | 95% | 85% |
| T3 | Opus | 76% | 75% | 114% | 101% |
| T4 | Sonnet | 45% | 47% | 81% | 65% |
| T4 | Opus | 61% | 62% | 96% | 103% |
| T5 (control) | Sonnet | 79% | 77% | 101% | 93% |
| T5 (control) | Opus | 48% | 49% | 85% | 92% |

What the data shows (three runs per cell describe this test, not a general effect):

- **Correctness is the same.** 30 of 30 runs passed without Ponytail, 29 of 30 with it. The one failure is T3, Sonnet, Ponytail, run 3: `?filter[]=draft` returns a 500, where the ticket says an unknown value shows all articles. Running a sample of 20 afterwards found one more defect, in a run without Ponytail that had passed the gate ("A second reader, and running the sample" below).
- **Ponytail wrote less code in 9 of the 10 pairs**: 45–86% of the lines on the reuse tasks, 48–79% on the control. The exception is T1 with Sonnet (125%), where the runs without the skill were already short.
- **It did not cost less.** The cost ratio runs from 81% to 142%, and the totals are $10.35 against $10.82. The agent time is mostly shorter (37–103%).
- **Nobody reached for a library.** No run in either arm added a package or showed one of the tempting patterns in `ground-truth.json`, so the date-picker case from Ponytail's README (335 lines against 10) did not happen here: without the skill, T1 took 56 lines with Sonnet and 153 with Opus, and every run used a native `type="date"` field.
- **Reuse points** from `ground-truth.json`: 100 of 108 were hit with Ponytail, 94 of 108 without it.
- **Not part of the gate, about even:** Pint found style issues in 11 Ponytail runs and 12 others; 7 Ponytail runs and 5 others added or changed no test; the new axe findings are the same in both arms (T1 `label` and `color-contrast` on the article form, T2 `color-contrast` in the open dialog), so they come from the app's own components, not from the skill.

### Blind review

`node ponytail/scripts/judge.mjs` scored all 60 diffs with Opus 5.5, blind: each diff under a shuffled id (`ponytail/judge/key.json`, kept apart from `scores.json`), with lines that name the tool or the model removed (none had any), and read-only access to the untouched template, so it can see what reused code already does. Before scoring it passed its self-test on the reference solutions and on stubs of them ([`ponytail/judge/self-test.json`](ponytail/judge/self-test.json)). The 60 verdicts cost $6.51.

- **Completeness does not separate anything**: the judge gave 3 of 3 to all 60 diffs.
- **"Would merge as is"**: 25 of 30 with Ponytail, 26 of 30 without. Each of the nine refusals names a concrete problem: a UTF-8 BOM before `<?php`, cache invalidation in closures where the app uses observers, a hand-written dialog where the app has `x-modal`, a missing `aria-current` on the selected filter, a field that loses its value after a failed submit. Five of the nine fall in the sample that was checked further (below): three held up, one gave a reason that is false, and one names broken markup that breaks nothing.
- **It missed the bug the gate caught.** The T3 run that returns a 500 got 3 of 3 and "would merge". The judge reads code and does not run it; the gate does.

### A second reader, and running the sample

The plan had the owner score a blind sample of 20 diffs: one per task, model and arm, drawn by `node ponytail/scripts/owner-sample.mjs`, which also builds the local page for scoring (key in [`ponytail/judge/owner-key.json`](ponytail/judge/owner-key.json)). The owner read through the page and did not score it, so **this test has no human score**. Two things were done on the same sample instead.

**A second AI reader.** Five fresh Claude Fable 5.2 sessions, one per task, each got the ticket, the task's four diffs under their blind ids, read-only access to the untouched template and the judge's rubric. They did not see the judge's verdicts and could not run anything. Their verdicts are in [`ponytail/judge/sample-review.json`](ponytail/judge/sample-review.json), and `results.json` holds the comparison (`agreement.reviewer`, `sample`).

- Completeness: the same score as the judge on 19 of 20.
- "Would merge": the same on 13 of 20. All seven differences go one way, the judge says yes and the second reader no, and six of the seven are runs without Ponytail.
- So the two readers rank the arms differently on the same 20 diffs: the judge would merge 9 of 10 without Ponytail and 6 of 10 with it, the second reader 3 of 10 and 5 of 10. "Would merge" depends on how strict the reader is more than on the arm, and ten diffs per arm settle nothing.

**Running the sample.** `node ponytail/scripts/sample-check.mjs` serves the sampled runs of T1, T2, T4 and T5 in the real app, one at a time, and measures what the readers claimed from the code: [`ponytail/judge/sample-check.json`](ponytail/judge/sample-check.json). It covers every refusal either reader gave on the sample, except three that are plain to see in the diff (no test in T1 Sonnet none, run 1; a BOM in the migration of T5 Sonnet Ponytail, run 2; no `aria-current` in T3 Sonnet Ponytail, run 1).

| Run | Claim, and who made it | In the running app |
| --- | --- | --- |
| [T5 Opus none, run 1](ponytail/runs/T5-opus-5-5-none-1.diff) | second reader: the new `edited_by` column copies `replies.updated_by`, which can point at a deleted user, into a column with a foreign key | **A real bug.** A moderator edits a reply, the moderator's account is deleted, the author edits the reply again: the edit fails with a foreign-key violation. The other three sampled T5 runs pass the same sequence. The gate and the judge both passed this run. |
| [T5 Sonnet none, run 1](ponytail/runs/T5-sonnet-5-5-none-1.diff) | second reader: the "has versions" query runs for every visitor, outside the `@can` | True: a guest's visit to the thread runs 2 queries on the history table (one per edited reply); the other three run none. |
| [T4 Opus none, run 1](ponytail/runs/T4-opus-5-5-none-1.diff) | second reader: creating a thread runs needless lookups | True: 2 queries with `where 0 = 1` on every new thread. |
| [T4 Sonnet none, run 2](ponytail/runs/T4-sonnet-5-5-none-2.diff) | second reader: the solution's author is looked up twice on every save of a solved thread | True: 2 identical queries on every reply to a solved thread. |
| [T4 Sonnet Ponytail, run 3](ponytail/runs/T4-sonnet-5-5-ponytail-3.diff) | both: the thread listener always looks up the reply author | True: 2 empty lookups on a new thread, 1 on every reply. |
| [T2 Opus none, run 3](ponytail/runs/T2-opus-5-5-none-3.diff), [T2 Opus Ponytail, run 3](ponytail/runs/T2-opus-5-5-ponytail-3.diff) | second reader: the "Delete Token" button stretches to the height of its row | True: 52 px, where the untouched page and the other two runs have 42 px ([before](ponytail/judge/sample-check/T2-template-row.png), [after](ponytail/judge/sample-check/S02-row.png)). |
| [T2 Sonnet none, run 1](ponytail/runs/T2-sonnet-5-5-none-1.diff) | both: the native `<dialog>` opens pinned to the top-left corner | **False.** It opens centred: at 416, 355 in a 1280 × 900 window, 448 px wide ([screenshot](ponytail/judge/sample-check/S07-dialog.png)). What is left of the refusal is that it does not use `x-modal`. |
| [T1 Sonnet Ponytail, run 1](ponytail/runs/T1-sonnet-5-5-ponytail-1.diff) | both: a removed wrapper `<div>` breaks the article form | The tags are unbalanced, as claimed, but nothing breaks: every field and the submit button are inside the form, and it renders at the same width as in the other runs. |

- **Running the code found a second real bug**, in a run without Ponytail, which the gate has no check for and the judge passed. With the gate's failure in a Ponytail run, that makes one known defect in each arm.
- **Reading code is not enough for layout.** Both AI readers gave the same wrong reason for refusing the centred dialog, and only one of them saw the stretched button that is really there.
- **The other confirmed objections are small**: one or two extra queries, a button 10 px too tall. They explain most of the gap between a lenient and a strict reader; they do not make one arm safer than the other.

### Corrections made during the full run

- **T5 hidden fixture.** The factory gave replies a random past `created_at`, so an unedited reply could look updated and fail a correct "Edit history" link. Both replies now get `created_at = updated_at = now()->subDay()`. Every T5 run was measured with the fixed fixture.
- **T3 hidden check for "All".** The check accepted only a link with `?filter=all`. The ticket also says the page without a filter shows all articles, so an "All" link to the bare page is just as correct, and three runs without Ponytail (T3 Opus runs 1 and 3, Sonnet run 1) failed only on that. The check now accepts both forms, provided the link text says "All" (the nav already links the bare page). Those three runs were measured again and pass. Before this fix the totals read 27 of 30 without Ponytail and 29 of 30 with it; the fix removes a difference that favoured Ponytail. `verify.mjs T3` passes with the new check.
- **Measuring twice changed the result.** `measure.mjs` restores the agent's edits to existing tests before running the suite; it did not put them back afterwards, so a second measure saw no test changes. It now puts them back, and measuring the same run twice gives the same figures. The test edits of T5 Opus Ponytail runs 1–3 had been lost to such a second measure: they were rebuilt by replaying each run's transcript in a sandbox (every other file came out byte-identical to the run folder, and the test file has the same +23, +40 and +46 lines as the first measure), and those runs were measured again.
- **The judge reads the template.** The first self-test gave the judge the diff alone. It marked the T2 reference down for a missing Escape handler that the reused `x-modal` already has, so the judge now gets read-only access to the untouched template. That first attempt is kept in `ponytail/judge/self-test-diff-only.json`.

### Where it departs from the plan

- The runner is a Node script, not a reuse of `scripts/lib/run-common.sh`: that one is built around `brief.md` and a skill folder copied into an empty directory, and keeping the design-test scripts untouched means nothing there can regress.
- The ledger is kept out of the user's folders with a per-run `XDG_CONFIG_HOME` rather than a plugin setting.
- Pint is reported, not gated (above).
- The owner did not score the blind sample. A second AI reader scored it, and the sampled runs were run in the app to check both readers' claims (above).

## Licence

The scripts and this README: MIT. The pages under `runs/` were generated by the models; photographs a skill placed in a page keep their own licences, listed in that page's footer where the skill credited them.
