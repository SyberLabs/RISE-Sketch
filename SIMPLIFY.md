# Simplify pass (2026-12)

Goal: question every big abstraction, cut branches and lines 2–4×, type strictly, add AI-agent
lint rules. **Result: 1.19× fewer lines, not 2×.** Most of the cut is a duplicate copy of shipped
code (the forms lab) and leftover build-wave sandboxes. `src/` itself is a tested, deterministic
drawing engine whose module APIs are pinned by 1,254 unit tests and 34 browser scenarios; a 2×
cut there means rewriting the product, and this pass did not do that.

## Before / after

Code = tracked `*.ts *.mjs *.js *.html *.css` outside `docs/`, counted with
`cat $(git ls-files … | grep -v '^docs/') | wc -l`. Decision points = sum of (CCN − 1) over every
function lizard 1.26.1 finds in `*.ts *.mjs *.js` (`lizard -l typescript -l javascript --csv`).

| | Before (`d56c6c9`) | After |
|---|---|---|
| Code lines | 71,501 | 60,034 (−16 %, 1.19×) |
| `src/` lines | 36,932 | 36,882 |
| Code files | 296 | 238 |
| Decision points | 13,479 | 11,509 (−15 %) |
| Functions over CCN 10 | 302 | 263 |

"After" includes the new `eslint.config.js` and `scripts/lint-ratchet.mjs`.

## Abstractions questioned

- **Forms lab (`lab/forms`)**: deleted. All seven prototypes were promoted into
  `src/ink/operators` with unchanged geometry and all seven test files were ported to
  `tests/ink-forms.*`; the lab was a second copy of both. The design briefs moved to
  `docs/forms/briefs/`. The lab's 56 generated screenshots went with it.
- **`registerOperator` / runtime operator registry**: deleted (only the lab used it).
  `operatorFor` is now a table lookup.
- **Module sandboxes (`sandbox/`)**: deleted. Self-check pages from the first build waves;
  nothing imported them.
- **`procedural-ink.html`**: deleted (the original demo; git history keeps it).
- **`docs/contract-requests`, `docs/integration`**: deleted (resolved build-wave logs).
- **`render/live.ts` barrel**: collapsed. Importers name the `live/*` module they use; its
  spec comment now heads `live/layer.ts`.
- **Re-exports in `input/index.ts`, `render/renderer.ts`**: deleted (no importers).
- **~205 exports used only inside their own module**: un-exported, so `noUnusedLocals` guards
  them; 26 exported helpers nothing called (box/matrix/number helpers, `lchToCss`, `gzipText`,
  `thumbFromSnapshot`, …) deleted.
- **Versioned operators (`sprout.v1/v2`, `drift.v1/v2`)**: kept. Old `.rise` files and remix
  links cook with the version they were drawn with; deleting v1 changes saved drawings.
- **Frame loop + `Jobs` + `Kitchen` scheduler**: kept. Three consumers (cook queue, occupancy
  warm-up, tiles), separately tested; inlining moves the code, it does not remove it.
- **`Store` / `Runtime` / `Intent` dispatch**: kept. `Intent` and `KeyAction` are already
  discriminated unions; dispatch now ends in `assertNever` and checks one busy set.
- **`scripts/shrink.ts` (build-time const-enum inlining and private renaming)**: kept. It holds
  the single-file bundle budget (DESIGN §9) and has its own test.
- **Debug plumbing (`app/debug.ts`, `app/perf.ts`, `render/stats.ts`)**: kept. Compiled out of
  production (`__DEBUG__`); the e2e suite drives it.
- **`account/` backups and `worker/`**: kept (shipped features).

## Complexity report

| Function | Before | After |
|---|---|---|
| `render/renderer.ts` frameInner | 76 | 12 (largest step: compositeFrame 22) |
| `input/keys.ts` keyAction | 73 | 9 (two lookup tables, two named predicates) |
| `app/controller.ts` dispatch | 67 | 50 (flat switch over `Intent`, `assertNever`) |
| `app/controller.ts` key | 34 | 3, plus `keyIntent` 28 (flat, exhaustive) and `escapeIntent` 6 |
| `app/tool.ts` loadTool | 25 | 9 |
| `doc/serialize.ts` readStroke | 25 | 5 |
| `doc/document.ts` shapeCheck | 25 | 12 |

Extracted: `trackFrameInterval`, `releaseStaleLiveHolds`, `applyCamera`, `liveFrame`,
`tilesFrame`, `tileBudget`, `compositeFrame`, `commitTxns`, `bloomFrame`, `keyIntent`,
`escapeIntent`, `pickCustom`, `readNumbers`, `readSymmetry`, `readCalib`, `readColor`,
`readSym`, `readXf`, `readVec2`, `readSamples`, `readPools`, `checkAdd`, `checkReplace`.

## Types and lint

- `tsconfig.json`: `noUnusedParameters` and `noImplicitReturns` now on (`strict`,
  `noUnusedLocals`, `noImplicitOverride`, `noFallthroughCasesInSwitch` were already on).
- Not enabled: `noUncheckedIndexedAccess` (6,058 errors, almost all typed-array indexing in
  the geometry code) and `exactOptionalPropertyTypes` (35 errors). Both are remaining work.
- `eslint.config.js` (eslint 10 + typescript-eslint, type-aware) applies the standard's table:
  complexity 8, max-depth 3, 50-line functions, 300-line files, 3 params, no `any`, no `!`,
  exhaustive switches, strict booleans, no unnecessary conditions, no nested ternaries,
  no-else-return, prefer-const, no-param-reassign. Tests relax size limits only.
- `npm run lint` runs in CI; `npm run check` runs typecheck, lint and unit tests.
- **Ratchet:** `eslint.ratchet.json` lists 187 legacy files, each held at the limit it had at the
  end of this pass (threshold rules) or with the rule off (type rules). Regenerate with
  `node scripts/lint-ratchet.mjs`; limits may only go down. One limit went up during the pass:
  `render/renderer.ts` file and closure length (+25 lines), the cost of naming frameInner's
  steps while its complexity fell from 76 to 22.
- `.mjs` scripts are linted for shape but not type-checked (`checkJs` on `scripts/e2e.mjs`
  would be its own project). `eslint.config.js` and `scripts/lint-ratchet.mjs` are type-checked.

## Verified

| Command | Before | After |
|---|---|---|
| `npm run typecheck` | pass | pass |
| `npx vitest run` | 84 files, 1,254 tests pass | 84 files, 1,254 tests pass |
| `npx eslint .` | (no linter) | pass |
| `npx vite build` / `--mode single` / `--mode debug` | — | pass |
| `node scripts/e2e.mjs --no-build` | not run | 33/34 on a shared 4-CPU machine; `timelapse-vertical` timed out waiting for its toast and passed when re-run alone (`--only timelapse-vertical`, 14.8 s) |

Not run: `scripts/account-e2e.mjs`, `scripts/bench-zoom.mjs`, the CI `--budget` shard on its own.

## Remaining work

- Hotspots still over CCN 30: `render/raster.ts` drawCooked (76), `render/live/items.ts`
  stepPolys (58), `render/tessellate.ts` gather (52), `ink/operators/plait.v1.ts` walk (51),
  `app/controller.ts` dispatch (50), `render/live/stroke.ts` sync (49), `ink/cook.ts` finish (48)
  and build (41), `ink/operators/craze.v1.ts` cookPlate (40). The frozen operators (`*.v1.ts`)
  are pinned by golden hashes, so they can only be restructured bit-for-bit.
- Largest files on the ratchet: `render/renderer.ts` (one 1,000-line closure), `ink/cook.ts`,
  `input/arbiter.ts`, `render/tiles.ts`, `render/tessellate.ts`.
- 330 non-null assertions and 127 strict-boolean findings sit behind the ratchet.
- Turn on `exactOptionalPropertyTypes` (35 call sites) and, file by file, `noUncheckedIndexedAccess`.

## Round 3 (2026-12-08)

Same counting command as above. **59,843 lines** (60,034 at the start of the round, −191);
cumulative 71,501 → 59,843, **1.19×**. Still well under 2×, and it cannot get there without
removing features or rewriting the drawing engine.

Collapsed (tests only; `src/` had no second copy of anything this pass could merge):

- **Copy-pasted operator-test gestures** (`loop`, `corners`, `tap`, `sig`, `straight`) in seven
  `ink-forms.*.test.ts` files: one copy each in `ink-forms.fixtures.ts` (about −95 net).
- **Drift v2 / Sprout v2 test helpers** (`wave`, `curl`, the per-point poly reader,
  `ribbonClear`): one copy in the fixtures (about −40 net).
- **Three mulberry32 RNGs** (`rng`, `mulberry`, `mulberry32`): one, `mulberry32` (about −17 net).
- **Two `FakeDoc` test doubles**: the render-world rig reuses the scene-sched one (−35).
- `eslint.ratchet.json` regenerated: three entries dropped, none raised.

Considered and not done:

- `sprout.v1`/`sprout.v2` and `drift.v1`/`drift.v2` share ~130 lines of constants and helpers.
  Sharing them means editing the v1 files, and DESIGN §7.5 rule 9 says "Never edit v1".
- `src/` duplicate scan (6-line windows across files) finds nothing else over 3 windows.
  Unused-export scan: none left after round 1.

Feature candidates (owner's call; none removed). Even all of them is about 3,000 lines, which
would take the cumulative ratio to about 1.26×, not 2×:

| Feature | Lines |
|---|---|
| Share timelapse (`export/timelapse.ts`, `export/mp4.ts`) | 553 |
| Remix links (`persist/remix.ts`, `app/remix.ts`) | 370 |
| Replay and the first-run seed (`app/replay.ts`, `render/live/play.ts`, `assets/seed.ts`) | 581 |
| Account backups (`account/*`) | 240 |
| Remixable PNGs (`persist/pngproject.ts`) | 103 |
| Charcoal paper tooth (`ink/tooth.ts`, `render/tooth.ts`) | 504 |
| Night bloom (`render/bloom.ts`) | 273 |
| Recent drawings (`ui/recent.ts`) | 186 |

(Sizes are the main module only; their tests and e2e scenarios would go with them.)

Verified: `npm run typecheck` pass; `npx eslint .` pass; `npx vitest run` 84 files,
1,254 tests pass (same count as before the round).
