# CLAUDE.md

Guidance for Claude Code in this repository.

## What this is

**GardenSync 9**: a living garden in the browser. Build the beds you really own on a painted 3D lawn, to
the inch, drag in plants at their grown size, see what shades, crowds or helps what, and get one clear
job at a time with dates from 30 years of weather for the gardener's own town (East Canton, Ohio is
built in). Local-first: no accounts, no backend, no assistant, no keys.

Version 9 is a ground-up rebuild on branch `v9` (begun 2027-01-01). `master` and the live site are still
8.4. The 7.x app is at tag `v7-final`.

**Read first, every session:** `HANDOFF.md`, `PROGRESS.md`, `docs/v9/CONCEPT.md` (who it is for and the
rules), `docs/v9/DECISIONS.md`, `docs/STEWART_FEEDBACK.md` (outranks any critic).

The sibling edition, *A Quiet Almanac*, is a separate repo (`Samizdat-Publications/gardensync-almanac`)
and shares no code. Never change it from here.

## Commands

```bash
npm run dev            # Vite dev server, http://localhost:5173
npm run check          # THE gate: typecheck, unit (two time zones), build, size budget, e2e. ALL GREEN or FAILED
npm run check -- --quick   # same, e2e in Chromium only
npm test               # unit tests only (Vitest)
npm run e2e            # Playwright against the production build in dist (build first)
npm run deploy:preview # build and deploy to https://v9.gardensync-e4e.pages.dev
npm run deploy:production # the live app, at release only
node tools/play.mjs SCRIPT.mjs 1280x850 "?today=2027-07-08" [touch]   # play a script, take screenshots
```

`?today=YYYY-MM-DD` pretends it is another day. Firefox runs only in CI (Playwright's Firefox will not
start on Stewart's Windows build). Playing needs the GPU flags in `tools/play.mjs`; screenshots go to
`D:\AI\projects\gardensync\shots`.

## Architecture

- **Stack:** Vite 8, TypeScript 7 strict, Preact 11 with `@preact/signals`, three.js, valibot. No CSS
  framework, no date library, no chart library.
- `src/domain/`: dates, climate maths, the plant library, sowing windows. Pure, carried over from 8.x
  because it is checked fact. Lengths here are centimetres.
- `src/garden/`: the garden document and its schema (`model.ts`), bed shapes, the catalog, the example.
- `src/science/`: everything the app knows: sun and shade, fit (`fit.ts` is the judge), friends, timing,
  jobs (`plan.ts`), water, harvest, shopping, rotation, words. Pure TypeScript. Inches.
- `src/world/`: the painted garden: ground, beds, plants, light, weather, bees. Draws; decides nothing.
- `src/platform/`: the weather service, old saves (`v7.ts`, `v8.ts`), calendar files.
- `src/ui/`: panels (Preact) and `stage.ts`, which turns hands on the garden into changes. `store.ts`
  holds the signals.
- **State:** one immutable garden document in a signal, replaced by `change(label, garden)`; undo is a
  stack of earlier documents. Selection, view and the day shown are separate signals.
- **Dates:** integer day numbers and ISO strings. Never do arithmetic on JS `Date` objects.
- **Ground plane:** inches, +x right, +y toward the viewer (south). The 3D world is in feet.

## Rules

- **Never put user text into `innerHTML` or `dangerouslySetInnerHTML`.** Preact escapes text.
- Everything read from storage or a file goes through the schema in `src/garden/model.ts`.
- Plant data: every number needs sources; care notes never contain absolute dates or place names (a lint
  test enforces this). Companion claims carry a reason and `tested` or `traditional`.
- Look: tokens at the top of `src/ui/app.css`. Text is never under 16 px. Crimson is only for the next
  job and for a refusal. No all-caps labels, no dots between words, no arrows in buttons, no rows of
  identical rounded cards. Plain words a grandmother would use. Every tool keeps its word, phone too.
- Tap then tap must work wherever drag does, and so must the keyboard.
- Art: paintings are made with Nano Banana 3 inside Antigravity, never through the API (Stewart's call).
  Raw files live in `D:\AI\projects\gardensync\studio`; only finished webp goes in the repo.
- No Canton group or personal content anywhere in the app or the tree.
- Stage explicit paths. Never `git add -A` or `git add .`: `.claude/data/` holds a plugin database and
  Stewart keeps personal garden files and photos in the repo folder that must never be committed.
- No em dashes in anything a person reads (UI text, docs, commit messages). Code comments are fine.
- Commands written for Stewart are one-line Windows PowerShell 5.1 with full absolute paths.
- Nothing is "done" without `npm run check` output to show for it. Mark anything unchecked UNVERIFIED.

## Deploy

Cloudflare Pages project `gardensync` (production alias `gardensync-e4e.pages.dev`, production branch
`master`). `scripts/deploy.mjs` deploys from inside `dist/` so the landing page's Pages Function in
`functions/` is never uploaded with the app. Production deploys, merges to `master`, pushes of `v9` to
the public repo, tags and GitHub releases need Stewart's yes.

The landing page lives in `site/` (deployed separately as `gardensync-landing`) and still shows 8.4.
