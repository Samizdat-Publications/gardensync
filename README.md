<p align="center">
  <img src="public/icons/crest.png" alt="GardenSync" width="180" />
</p>

# GardenSync

![Status: v1.0](https://img.shields.io/badge/status-v1.0-2ea043)

[**Open GardenSync**](https://gardensync-e4e.pages.dev) or [see what it does](https://gardensync-landing.pages.dev).

**Build your real garden in your browser, plant it, and be told what to do and when.**

Put your raised beds, stock tanks, pots and buckets on the grass, to the inch. Drag in plants at the
size they will really grow to. GardenSync keeps tall things from shading short ones, shows who helps
whom, and hands you one clear job at a time, with dates worked out from 30 years of your own town's
weather. No account, no server: your garden stays in your browser and works offline.

![Standing in the example garden on July 24, tomatoes, beans, peppers and borage at full size](docs/media/shot-walk.jpg)

---

## What it does

- **Your beds, as they are.** Wood and metal raised beds, stock tanks, pots, buckets, grow bags,
  barrels, waist-high tables and plots in the ground: 20 kinds to start from, in rectangles, circles,
  ovals, L and U shapes, hexagons and more, adjustable to the inch. Add the fence, shed, tree or house that throws shade.
- **It will not let you crowd or shade a plant.** Every plant is shown at its grown size. While you
  drag one, the soil shows where it would do well. Let go somewhere bad and it moves to the nearest
  good spot and says why in one sentence. You can always overrule it.
- **Shade is real.** The sun crosses the sky for your latitude and day, over the heights your plants
  will have by then. Turn on the sun and see the hours each corner of each bed gets.
- **Friends and trouble, seen in the garden.** Bees fly from the borage to the squash while both are in
  flower. Each claim says whether it was tested, with a link to the study, or is garden lore.
- **Flowers where they help.** The flower shelf looks at what you grow, says which flowers would do the
  most for it, and where to put them.
- **What to do, and when.** One job at a time with the steps to do it: order, fill, sow, plant out,
  thin, feed, pick. Each plant says whether to buy young plants or start seed, and what it costs.
- **The whole year in your hand.** Slide the wooden ruler and the garden grows, flowers, fruits and goes
  under snow.
- **Water, shopping and harvest.** Gallons for each bed this week after rain, a shopping list by season,
  pounds of food to expect, and a place to write down what you really picked.
- **Next year remembers this one.** Start a new year and GardenSync warns when a family of plants is
  going back into the same soil.
- **For the fridge and the calendar.** Print the year on a page or put every job in your calendar.

| | |
|---|---|
| ![The example garden in July with the plant shelf](docs/media/shot-garden.jpg) | ![A zucchini's card with its helpers and how to start it](docs/media/shot-plant.jpg) |
| ![My year: the next job with its steps](docs/media/shot-year.jpg) | ![Hours of sun on every bed](docs/media/shot-sun.jpg) |

---

## Your data

Everything is kept in your browser's own storage. There is no server and nothing is counted. The one
outside service is [Open-Meteo](https://open-meteo.com/), asked for a town's weather records and the
forecast; only the place goes in the request. Browsers can clear site data, so save a copy now and then
(Settings, Save a copy).

Gardens from GardenSync 7 and 8 open in the same browser, and files saved from them open too. The old
saves are left untouched.

## How the dates are worked out

For each of the last 30 years GardenSync finds the last freeze of spring and the first of fall. Tender
plants wait for the date that is safe nine years in ten, and for soil warm enough to grow in. Published
planting guidance, such as "sow peas 4 to 6 weeks before the last frost", is applied to your dates and
checked against the temperatures each plant needs. Weather grids can be off in valleys, by big lakes and
in cities, so you can set your own frost dates and every job moves with them. The method is in
[docs/v8/SCHEDULE_SPEC.md](docs/v8/SCHEDULE_SPEC.md), and where the sizes, sun and water numbers come
from is in [docs/v9/research](docs/v9/research).

---

## Developing

You need Node 22 or later.

```bash
npm install
npm run dev            # http://localhost:5173
npm run check          # typecheck, unit tests in two time zones, build, size budget, end-to-end tests
```

- `src/domain/`: dates, climate and the plant library. Pure TypeScript.
- `src/garden/`: the garden document, bed shapes and the catalog.
- `src/science/`: sun and shade, fit, friends, timing, jobs, water, harvest, shopping. Pure TypeScript.
- `src/world/`: the painted 3D garden (three.js).
- `src/platform/`: storage, old saves and the weather service.
- `src/ui/`: the panels (Preact).

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to add a plant or fix a date.

## Credits

Weather and place search by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Planting guidance from
university extension services and the RHS, cited plant by plant. Type: Besley and Libre Franklin.
Garden paintings and crest made for this project with Nano Banana 3.

A sibling project, [A Quiet Almanac](https://github.com/Samizdat-Publications/gardensync-almanac), is a
calmer, printed-page take on the same idea.

## License

[MIT](LICENSE)
