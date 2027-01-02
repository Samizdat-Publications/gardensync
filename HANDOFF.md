# Handoff

Newest first. Read this, then [PROGRESS.md](PROGRESS.md), then
[docs/v9/CONCEPT.md](docs/v9/CONCEPT.md) and [docs/v9/DECISIONS.md](docs/v9/DECISIONS.md), then
[docs/STEWART_FEEDBACK.md](docs/STEWART_FEEDBACK.md) (Stewart's notes outrank any critic).

## 9.0 released (2027-01-01): start here

**State:** 9.0.1 is on `master`, tagged v9.0.1, released on GitHub and live at
https://gardensync-e4e.pages.dev. Branch `v9` is merged; `npm run deploy:preview` still goes to
https://v9.gardensync-e4e.pages.dev. Somebody with 8.4 open gets 9 at their next load after it has
downloaded in the background (`tests/e2e/update.spec.ts`), and their garden comes across.

**Landing page** (https://gardensync-landing.pages.dev), step by step. Deploying from inside `site-dist`
drops the media function, and then Safari does not play the films and the ruler cannot pull them:
1. Only when the look has changed: `npx vite --port 5199`, then `node tools/showcase/film.mjs [names]`.
   Names: year, film (the hub's), build, refuse, sun, jobs, friends. About a minute each.
2. `node tools/showcase/site.mjs` puts `site-dist` together (page, art from `public/art`, headers).
3. `npx wrangler pages deploy site-dist --project-name=gardensync-landing --branch=main` from the root.
4. A ranged request (`curl -H "Range: bytes=0-99"`) for `/media/year.mp4` must return 206.

**Art:** all 79 plants have their own painting, painted in Antigravity. The list with every figure's place
is `src/world/sprites.json`. Studio: `D:\AI\projects\gardensync\studio`. A plant added later without a
picture borrows a near relative's (`STAND_IN` in `src/world/flora.ts`). `tools/art/slice.py` has short lists
at the top for the sheets that need special care (roots to bury, feathery leaves, shown in leaf).
When new sheets land in `studio\out\plants\deliverables`:
1. `python tools/art/slice.py D:/AI/projects/gardensync/studio/out/plants/deliverables`
2. `python tools/art/shelf.py`
3. Bed thumbnails only if the beds changed: `node tools/thumbs.mjs`, then `python tools/art/beds.py`.
Antigravity runs only with `--mode auto`; the image allowance resets weekly.

**Lake towns:** the weather source puts Duluth's last frost in late April whichever of its four models is
asked (best_match, era5, era5_land, era5_seamless), so changing the model or the grid cell does not help.
A fix needs frost dates from weather stations (the NOAA 1991 to 2020 normals are the likely source).

**Local checks:** when many other programs are running here, browser tests can stall for reasons that are
not the app's (on 2027-01-01 there were 1,745 processes and under 1 GB free). GitHub runs the same tests on
clean machines; trust that when the two disagree.

**Known gaps:** inches only; the year ruler is January to December, which cuts a southern summer in two;
frost dates for towns on a big lake or up a hill can be off by two weeks or more (Settings lets you set
your own, and says so); Safari on a real iPhone or iPad, pinch zoom with real fingers, a screen reader
and the printed fridge page on a real printer are UNVERIFIED.

## 8.4 released (2026-10-31)

**State:** 8.4 is on `master`, tagged v8.4.0, released, live at https://gardensync-e4e.pages.dev, and
the landing page at https://gardensync-landing.pages.dev shows it (new clips, stills and social card).

**Next:** no open ledger items.

## 8.3 released (2026-10-30)

**State:** 8.3 (plant data review) is on `master`, tagged v8.3.0, released on GitHub, live at
https://gardensync-e4e.pages.dev; the landing page says 8.3. Branch `plant-data-review` is merged.
Wrangler deploys here sometimes fail with "fetch failed" on the first try; a rerun works.

**Next:** ledger 118, 136 and 140 are the open items.

## 8.2 released (2026-10-30)

**State:** 8.2 is on `master`, tagged v8.2.0, released on GitHub, live at
https://gardensync-e4e.pages.dev; the landing page says 8.2. The `polish-8.1` branch is merged.

**Plant data review:** on branch `plant-data-review` (ledger 129 to 140; raw critique in
review/plant-data-argon-2026-10-30.json). Every changed date shows in the six goldens. Next: Stewart
says whether it ships as 8.3 (merge, version bump, CHANGELOG, deploy, tag, release).

## 8.2 polish (2026-10-30)

**State:** branch `polish-8.1` at the newest commit, pushed (also as `feature/polish-8.1`, which CI
runs). Preview https://polish.gardensync-e4e.pages.dev. Production still runs 8.1. Findings and
fixes: review/LEDGER.md 94 to 129. Open: ledger 118 (toast position on desktop) and 129 (some
plant-out windows look short; a plant data question, not UI).

**Next:** Stewart tries the preview. On his yes: merge to `master`, 8.2.0 with a CHANGELOG entry,
production deploy, tag, GitHub release, landing page version line (landing deploys to branch
`main` of `gardensync-landing`).

## 8.1 released (2026-10-30)

**State:** 8.1 (planting, rethought) is on `master` at 3210be2, tagged v8.1.0, released on GitHub,
and live at https://gardensync-e4e.pages.dev; the landing page says 8.1. The landing project's
production branch is `main` (deploy `site-dist` with `--branch=main`). The design is
docs/v8/PLANTING_UX.md; findings are review/LEDGER.md 84 to 93.

**Next:** 8.1.x polish: ledger 91 (corner resize handles) and 93 (companion link key, phone title,
phone icons on one-row patches). Check ledger 90 (taps after a touch paint) on a real phone.

## Release (2026-10-28)

**State:** 8.0 is live and the new landing page is deployed. Local remote `archive` is the private
old repo (push `v8` there). Branch `release-8.0` is one parentless commit with the 8.0 tree; it
becomes `master` of the new public repo, which Stewart creates with:

```powershell
cd "C:\Users\stewa\Documents\Claude\gardensync"; gh repo create Samizdat-Publications/gardensync --public --description "Garden bed planner for home gardeners anywhere: plan your beds square by square and get a sowing and harvest schedule from 30 years of weather for your own town." --homepage "https://gardensync-landing.pages.dev"; git remote add origin https://github.com/Samizdat-Publications/gardensync.git; git push origin release-8.0:master; git tag -a v8.0.0 release-8.0 -m "GardenSync 8.0"; git push origin v8.0.0
```

**Next:** PROGRESS.md "Current phase".

## Session 1, late (2026-10-28)

**State:** Checkpoint 2 is open: docs/v8/CP2_GATE.md, preview https://v8.gardensync-e4e.pages.dev.
Everything is committed on `v8` (8648268 and the gate doc after it); `npm run check` ALL GREEN.

**Next:** PROGRESS.md "Next (exact)". Stewart's notes in docs/STEWART_FEEDBACK.md come first.

## Session 1, evening (2026-10-28)

**State:** Checkpoint 1 passed (direction A, Plot). All screens but the planner are committed. The
planner (src/ui/planner/, tests/e2e/planner.spec.ts) was being built by a subagent; if this is a new
session, check `git status` and run `npm run check -- --quick` to see where it stands. The assistant
(src/ui/assistant/, src/platform/anthropic.ts, src/platform/image.ts), several gardens (Settings and
header), "Use my location" (first run), README and CONTRIBUTING are written and tested but
uncommitted, because the assistant imports src/ui/planner/placement.ts.

**Next:** PROGRESS.md "Next (exact)". Checkpoint 2 is the preview link plus docs/v8/CP2_GATE.md.

## Session 1, later (2026-10-28)

**State:** Phases 0 and 2 done; Phase 1 (design) waiting at Checkpoint 1 for Stewart to pick a
direction on the canvas https://claude.ai/artifact/5SYt7e5bGaegsR7ycEHbvZ (see docs/v8/CP1_GATE.md;
direction A "Plot" recommended). The domain core is complete and reviewed: climate, 63 plants,
companions, schedule with goldens, layout, ops, check, 7.x import, share, storage, store.
`npm run check` ALL GREEN, 645 unit tests.

**Next:** once Stewart answers, Phase 3: src/ui/styles/tokens.css copied from the canvas's
A-system artboard (pale loam beds, outlined glyphs, both themes), the glyph component from the
canvas symbols, the app shell and header (one component), first-run setup, the SVG planner with
tap to place, the season slider, the plant library and card. Every date on screen comes from
src/domain/schedule. Ledger items 2 to 20 are build requirements.

## Session 1, start (2026-10-28)

**State:** Phase 0 in progress on branch `v8`. The old 7.x app is gone from the tree; it lives at tag
`v7-final`.

**How to work:** autonomous between checkpoints (see "How I work autonomously" in the plan). Stop only
at a checkpoint, a usage limit, or an action the plan does not authorize. Log every judgment call in
`docs/v8/DECISIONS.md`. Never `git add -A` (`.claude/data/` holds a plugin database); stage explicit
paths. No em dashes in anything a person reads. Commands for Stewart are one-line Windows
PowerShell 5.1 with full paths.

**Gate:** `npm run check` must print ALL GREEN (`npm run check -- --quick` for Chromium only while
iterating).

**Prompt to paste into a fresh session:**

> Continue the GardenSync 8.0 rebuild in C:\Users\stewa\Documents\Claude\gardensync on branch v8.
> Read HANDOFF.md, PROGRESS.md, docs/v8/PLAN.md, docs/STEWART_FEEDBACK.md and review/LEDGER.md first,
> then carry on from "Next (exact)" in PROGRESS.md, working autonomously until the next checkpoint.
