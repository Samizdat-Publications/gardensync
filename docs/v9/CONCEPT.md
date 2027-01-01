# GardenSync 9: a living garden

Written 2027-01-01. Stewart's brief, in short: start over, do not like the look or feel of 8.x, make it
his signature creation, browser based, easy, beautiful, animated, nothing that looks prompted. Think as
a grandma and as an expert. Art comes from Nano Banana 3 run inside Antigravity, not through the API.
Decisions below are Claude's unless marked (S) for Stewart's own words.

## The one idea

You are looking at YOUR garden, in your light, on any day of the year you choose. It is a real place on
the screen: your boards, your stock tank, your buckets, under the sun as it really moves over your town.
Drag time and it grows. Everything the app knows (shade, crowding, friends, frost, thirst, what to do
today) is something you SEE happen in that place first and read about second.

The evidence for this: the two reference pictures Stewart kept in the repo folder are both tilted views
of lush beds with weathered boards, mulch paths and bed names painted on the wood. 8.x is a flat grid
with icons.

## Three steps, and they are the whole navigation

1. **Beds.** Drag in what you actually have: raised beds, stock tanks, pots, grow bags, buckets, in any
   standard shape, to the inch (S). Also things that cast shade: fence, shed, tree, house wall.
2. **Plants.** Drag plants in. The garden answers while you drag (see Rules you can see).
   Helpers (flowers) live here as their own shelf (S).
3. **My year.** What to do, step by step, with dates for your town (S).

## Who it must work for (each is a play test, not a slogan)

- **Ruth, 76**, iPad, reading glasses, two beds and six pots. Never drags things. Needs: tap then tap as
  an equal to drag, big type, one clear next job, no way to break anything (undo always in sight), a page
  for the fridge. Test: from nothing to a printed list with no help.
- **Dale, 61**, forty years of gardening. Will spot a wrong date in a minute. Needs: inches, his own
  spacing, varieties with days to maturity, soil temperature, where every number comes from, and the
  right to overrule the app. Test: he can correct it and it listens.
- **Maya, 31**, first house, one 4 by 8 kit and three buckets. Does not know what a transplant is. Needs:
  what fits, how many plants feed three people, seed or store plant, what to buy and when, how much soil.
  Test: she goes shopping with the right list.
- **The garden this began with**, East Canton: galvanized ovals, weathered planters, big pots of blueberries,
  an A-frame trellis. Test: their real garden can be rebuilt exactly. (Files are private, never commit.)

## Rules you can see

- **Shade is real.** Sun path for the latitude, plant heights from growth curves, sun hours worked out for
  every 3 to 6 inches of soil. While you drag basil, soil that will be too dark by July darkens as you
  watch, with the tomato's July outline standing there. Drop is refused, says why in one sentence, and
  the plant hops to the nearest spot that works (S: "it wont let you").
- It works both ways: you cannot put a tomato where it would put the peppers in the dark. And shade is
  sometimes a gift: lettuce behind tomatoes in July is marked as a good move.
- **Room is real.** Footprints at full size. Too close is refused. Bed depth and pot volume count too.
- **Overrule** is one small button on the refusal ("Plant it anyway"). It then stays marked as a conflict.
- **Friends and trouble (S), drawn as what actually happens:** bees fly the route from borage to squash
  on the days both are in flower; lady beetles and hoverflies patrol from alyssum; aphids gather on the
  nasturtium trap; shade falls cool and blue; trouble is a red knotted cord between the two plants.
  Every claim says whether it is tested or garden lore.
- **Ask this spot:** tap bare soil and it answers with what would do best right there, given its sun, its
  neighbors, its depth and the dates it is free, and why (S).
- **Flower helper (S):** shows which crops have no help, which weeks nothing is in bloom, and the spots
  where a flower would do most.

## My year

- The year runs along the bottom: frost, day length, your jobs, your harvest. Drag it, the garden grows.
- One card says the next job. Each job has how to do it, how many, and what you need.
- Seed or store plant: a plain verdict per plant with the reason and the cost, and you can flip it (S).
- Seedlings started indoors live on a potting bench in the scene, and move out on the day.
- Weather moves the jobs: a cold night holds the tomatoes back and says so.
- Water per bed and per pot, in gallons and minutes of hose, from real evaporation minus real rain (S).
- East Canton, Ohio built in and working offline; any other town from the same 30 year method (S).

## Extra things worth having

- **Plan it for me:** tap what your household eats, and it lays out the beds by the same rules.
- **Soil and shopping list:** bags or yards of soil per bed, seed packets, store plants, by week.
- **After this, what?** when peas come out on June 28 the gap shows and it offers what still has time.
- **Harvest forecast** in pounds by week. **Rotation** memory across years.
- **Stand in it:** drop the camera to eye level and look around the July you planned.
- Fridge page and calendar file.

## The look

- The garden is painted, not rendered and not icons: plants are opaque-paint botanical cutouts, observed
  from life, each at several true growth stages, standing in a real 3D garden with real sun shadows.
- The interface takes its light from the day being shown. Not cream, serif and terracotta; not dark with
  an acid accent; not glass cards; not rounded white panels with pale green pills (that was 8.x).
- Palette from the plot itself: kale (deep blue green ink), row cover (cool white), zinnia (the one loud
  color, for the thing to do next), squash blossom (harvest), frost (cold).
- Bed names are stenciled on the boards, with their size, as in Stewart's reference.

## How it is built

- Branch `v9` in this repo; `master` and the live 8.4 site stay as they are until Stewart says so.
- three.js for the garden, Preact and signals for the interface, TypeScript strict, local first.
- Kept from 8.x because it is checked fact and not look: the 63 sourced plant records, 53 companion
  pairs, 30 year climate maths, sowing windows tested against Ohio State dates. Everything seen is new.
- Raw art lives in `D:\AI\projects\gardensync\art-raw`; only finished web files go in the repo.
