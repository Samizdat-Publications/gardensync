---
name: project-conventions
description: GardenSync 9 coding conventions, architecture boundaries and technology choices. Auto-loaded so suggestions match the project's Vite + TypeScript + Preact + three.js stack, pure science layer, immutable garden document and testing rules.
user-invocable: false
---

# GardenSync 9 conventions

The architecture, layers and look are in the repo's `CLAUDE.md`. In short:

- Vite 8, TypeScript 7 strict (`noUncheckedIndexedAccess`), Preact 11 + signals, three.js, valibot.
  No React, CSS framework, date library, chart library or state library.
- `src/domain`, `src/garden`, `src/science` are pure and run in Node. Pass "today" in.
- `src/world` draws and decides nothing. `src/science/fit.ts` is the only judge of where a plant may go.
- Change the garden only with `change(label, garden)`. The label finishes the sentence "Undo ...".
  Live drags use the `draft` signal and commit once when they end.
- Geometry in inches on the ground plane (+y is south); the 3D world in feet; `src/domain` in centimetres.
- Dates are integer day numbers or ISO strings.
- Text through JSX only. Text never under 16 px. Real buttons, links and labelled inputs.
- Every action works by drag, by tap then tap, and by keyboard.
- New behavior comes with a unit test in `tests/unit/` or a played one in `tests/e2e/`; new screens go in
  `tests/e2e/access.spec.ts`.
- Look at a screenshot (`tools/play.mjs`) before calling anything visual done, phone and desktop.
- `npm run check` must print ALL GREEN before anything is called done.
