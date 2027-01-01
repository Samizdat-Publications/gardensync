# Plant body data: where the numbers come from

This goes with `src/domain/plants/body.json`. It covers 79 plants: the 63 crops already in the library and 16 new flowers, herbs and celery. All sizes are in inches, for a normal, well grown plant in a home garden in zone 6, not a record breaker.

## What each field means

- **heightIn, spreadIn**: full size as the plant is usually grown. Tomatoes are staked, cucumbers, peas and pole beans are on a trellis, squash and melons run along the ground.
- **spacingIn**: plant to plant in a raised bed. **rowIn** is the wider gap if you plant in rows.
- **daysToFullSize**: calendar days from going in the ground to full canopy. Perennials run over several years.
- **rootDepthIn**: where most of the water is taken up, for the watering sums. It is not the deepest root.
- **minSoilDepthIn**: depth of soil, not height of the pot.
- **minGallons**: soil per plant, not per pot.
- **plantsPerPot**: how many fit a 5 gallon bucket. 0 means do not put it in one.
- **storePlantUsd**: price per plant. A six pack is divided by six.
- **0 in a price or seed count** means it is not normally sold that way. Garlic has no seed packet, and carrots have no store plants.
- **Flower days**: plain numbers are days after planting. Dates such as "06-15" are for perennials in zone 6.
- **color.fruit** is filled only for real fruits, pods and ears. It is null for roots, heads, leaves and flowers.
- **flowers** is null for crops normally picked before they bloom, and for rhubarb, because the stalks should be cut. Rosemary is null because it usually spends the winter indoors here.

## Sources by field

| Field | Main sources |
|---|---|
| Height and spread | [NC State Extension plant toolbox](https://plants.ces.ncsu.edu/), [Missouri Botanical Garden plant finder](https://plantfinder.mobot.org/), Johnny's Selected Seeds variety pages |
| Spacing | The existing library records, [Colorado State vegetable planting guide](https://extension.colostate.edu/resource/vegetable-planting-guide/) (block spacing), Johnny's for herbs and flowers |
| Sun hours | [Rutgers FS129](https://njaes.rutgers.edu/FS129), Cornell home gardening, [Ohio State HYG-1624](https://ohioline.osu.edu/factsheet/hyg-1624) |
| Likes summer shade | Missouri Botanical Garden, the library's own `shadeTolerant` field, and a [University of Delaware lettuce trial](https://sites.udel.edu/weeklycropupdate/?p=19864) |
| Root depth | [FAO-56 table 22](https://www.fao.org/4/X0490E/x0490e0e.htm), lower figure of each range. FAO says the lower figure suits watering plans |
| Soil depth and gallons | [Colorado State](https://extension.colostate.edu/resource/vegetable-gardening-in-containers), [Texas A&M E-545](https://aggie-horticulture.tamu.edu/vegetable/files/2010/10/E-545_vegetable_gardening_containers.pdf), [Illinois Extension](https://extension.illinois.edu/container-gardens/growing-vegetables-containers), [K-State MF2134](https://bookstore.ksre.ksu.edu/pubs/MF2134.pdf), the library records |
| Water use (kc) | [FAO-56 table 12](https://www.fao.org/4/X0490E/x0490e0b.htm) |
| Who needs bees | [University of Minnesota](https://extension.umn.edu/pollination/requirements), [North Dakota State](https://www.ndsu.edu/agriculture/extension/publications/pollination-vegetable-gardens-and-backyard-fruits), [Montana State](https://montana.edu/extension/bigskybees/GardenVegetablesFruitsNeedPollination.html) |
| Nectar and pollen scores | [USDA bee attractiveness report](https://www.ars.usda.gov/ARSUserFiles/OPMP/Attractiveness%20of%20Agriculture%20Crops%20to%20Pollinating%20Bees%20Report-FINAL_Web%20Version_Jan%203_2018.pdf) |
| Which insects feed | [Oregon State PNW550](https://extension.oregonstate.edu/sites/default/files/documents/pnw550.pdf), [Clemson](https://hgic.clemson.edu/attracting-beneficial-insects/), University of Connecticut plant list, [NRCS phacelia guide](https://plants.usda.gov/DocumentLibrary/plantguide/pdf/pg_phta.pdf), [Xerces Great Lakes list](https://www.xerces.org/sites/default/files/publications/22-021_01_NPPBI%E2%80%94GreatLakes_web.pdf) |
| Bloom dates | Missouri Botanical Garden and [Missouri Extension G6650](https://extension.missouri.edu/publications/g6650), moved a little later for northern zone 6 |
| Cover crops | SARE pages for [crimson clover](https://www.sare.org/publications/managing-cover-crops-profitably/legume-cover-crops/crimson-clover/) and [buckwheat](https://www.sare.org/publications/managing-cover-crops-profitably/nonlegume-cover-crops/buckwheat/) |
| Prices | Johnny's packet prices, store listings for Bonnie plants and Burpee packets, spring 2026 plant sale lists |

## Which FAO crop each water number came from

The task named tables 12 and 17. Table 17, as printed, holds basal values that leave out water lost from bare soil, so every number here is from table 12.

| Plants | FAO-56 row used |
|---|---|
| Broccoli, cabbage, cauliflower, Brussels sprouts, carrot, celery, garlic, lettuce, onion, scallion, spinach, radish | Their own rows |
| Kale, collards, chard, kohlrabi, bok choy, arugula, leek, parsley, cilantro, dill | Small vegetables |
| Tomato, pepper, eggplant | Their own rows. Tomato uses the staked figure, 1.2 at its peak |
| Chili pepper, tomatillo, okra | Sweet pepper and tomato |
| Cucumber, zucchini, pumpkin, winter squash, watermelon, melon | Their own rows. Cucumber uses the trellised figure |
| Beet, parsnip, turnip, potato, sweet potato | Their own rows |
| Bush bean, pole bean, pea, fava bean | Green bean (trellised for pole beans), fresh pea, fresh fava |
| Asparagus, strawberry, mint, sweet corn, sunflower | Their own rows |
| Blueberry, raspberry | Berries (bushes) |
| Rhubarb | Asparagus, raised at the end because the leaves stay on |
| Crimson clover | Berseem clover, single cutting |
| Buckwheat | Sunflower and rapeseed |
| Sweet pea | Fresh pea, slightly lower |
| Basil, bee balm, lemon balm, catnip, and the annual and perennial flowers | Judgement, set at or a little below small vegetables and mint |
| Oregano, sage, thyme, rosemary, lavender, hyssop, yarrow | Judgement. FAO has no row for dry climate herbs, so these sit well below mint |

## Judgement calls

1. **Container sizes disagree by two to five times.** For a standard tomato, Illinois says 3 gallons, and Colorado and Texas say 5. I used 4. Cabbage runs from 1 to 5 gallons, and I used 3. Zucchini is 4.4 gallons, because a pot sold as 5 gallons holds a little less than that in soil.
2. **Soil depth is less than pot height.** Extension tables give the container. I took off an inch or more for the rim. A first draft that did not do this refused potatoes in a 10 gallon bag and parsley in a window box, which no gardener would accept.
3. **Tomato soil depth is 9 inches.** Colorado says a 12 inch deep container. K-State says 6 to 8 inches is the least a bed can have. At 9 inches, a fabric 5 gallon bag is allowed. More is better.
4. **Density is mostly by eye.** Few trials measure how much light a garden plant stops. Corn at 0.5 and tomato at 0.75 follow the brief, and the rest are ranked around them.
5. **Sweet corn is 78 inches.** Garden kinds run from 5 to 8 feet.
6. **Winter squash, pumpkin and watermelon are full vining kinds.** Bush kinds need about half the room.
7. **Blueberry is 60 by 54 inches.** Botanical gardens list up to 12 feet, but a pruned backyard bush rarely gets there.
8. **Blueberry, raspberry and perennial flower roots are set shallower than FAO's berry row**, because they feed near the surface.
9. **Crimson clover is treated as spring sown.** It is not reliably winter hardy in the colder half of zone 6.
10. **Sunflower is marked as not needing bees**, because it is grown here for cutting and for wildlife. Seed crops do need them.
11. **Okra is marked as not needing bees.** It can set pods with its own pollen, and none of the bee guides used here lists it as needing them. This one is general knowledge, not a sourced figure: the okra row in the USDA report could not be read cleanly.
12. **Fennel is the tall herb**, not the bulb. **Chamomile** is German, **lavender** is English, and **bee balm** is the red garden kind.
13. **Nectar and pollen follow USDA where it has a row** (+ is 1, ++ is 2). I kept 3 for known standouts: borage, phacelia, lavender, bee balm and crimson clover. Basil and oregano are one step above USDA. A pepper trial showed basil drawing bees strongly, and a UK garden center survey used oregano as its yardstick for a very attractive plant. Hyssop has one extra for bumble bees.

## How strict the helper claims are

There are 48 claims: 28 tested and 20 traditional.

**Tested** means a trial measured fewer pests, more helpful insects or a better crop beside that plant. Some of these are single, small or greenhouse trials, and the notes say so. **Traditional** means it is widely repeated, or the flower is known to feed useful insects, but nobody has shown fewer pests or more food beside it.

Most pest trials come from the [University of Minnesota companion planting review](https://extension.umn.edu/planting-and-growing-guides/companion-planting-home-gardens) and the [University of Florida guide IN922](https://edis.ifas.ufl.edu/publication/IN922). Each claim in the data has its own link.

Two findings worth showing off:

- **Basil beside peppers.** In a [field trial](https://doi.org/10.1007/s10841-015-9768-3), flowering basil brought more bees to the peppers, and the fruits were wider, longer and heavier.
- **Borage beside strawberries.** In a [home garden study](https://doi.org/10.1111/een.12880), plants beside borage gave about a third more fruit.

### Claims left out, and why

- **Beans feeding their neighbors.** Common beans are weak at fixing nitrogen and use what they make ([New Mexico State A-129](https://pubs.nmsu.edu/_a/A129/)). Only fava bean and crimson clover carry a nitrogen note, and only for the next crop.
- **Basil making tomatoes taste better.** No support found.
- **Marigolds against potato beetles or flea beetles.** The Minnesota review does not support either.
- **Sunflowers as a stink bug trap for peppers.** One [study](https://doi.org/10.1093/ee/nvv136) drew the bugs, but pepper damage did not fall.
- **Leeks against aphids on peppers.** Shown in a laboratory only.
- **Dill or cilantro for potato beetles.** The Florida guide supports dill beside eggplant. I could not confirm cilantro, so its note says only that it feeds hoverflies and tiny wasps.
- **Crimson clover helping blueberries set fruit.** SARE reports it, but that was fall sown clover in bloom with the bushes. Spring sown clover blooms too late.
- **Rosemary, oregano, parsley, mint and chives as pest repellents.** Only folklore lists were found.

### Tansy is left out on purpose

It spreads by seed and by root pieces, a plant can make over 50,000 seeds, it may be toxic to livestock, and it is on Minnesota's noxious weed list ([University of Minnesota](https://extension.umn.edu/invasive-species/common-tansy)). Yarrow, dill and fennel feed the same insects without that trouble.

## The 10 values I am least sure of

1. **daysToFullSize for perennials.** Blueberry 2000, asparagus 900, rhubarb 800, lavender and rosemary 700. Nobody publishes days to full canopy, so these are years turned into days.
2. **Density for herbs and flowers.** Ranked by eye, and could be off by 0.15 either way.
3. **kc for woody herbs and perennial flowers.** FAO has no rows for them.
4. **minGallons for tomato, eggplant, broccoli and cabbage.** Middle of a very wide range.
5. **Spread of pumpkin (120), winter squash (96) and watermelon (96).** The variety matters more than the average.
6. **Sweet potato spread (60).** Vines reach 8 to 10 feet in the south. A short northern season gives less, and I found no measured figure.
7. **Crimson clover timing.** Bloom at 75 to 105 days from a spring sowing is worked out from cover crop guides, not from a garden trial.
8. **Herb fennel size, bloom and survival.** It may die in a hard zone 6 winter, and first year plants are smaller and bloom later.
9. **Nectar and pollen for thyme, sage, nasturtium, zinnia, cosmos, calendula and alyssum.** USDA has no row, or only a partial one, so these are from extension lists and experience. They decide which flowers the app says bring bees.
10. **Prices.** Typical prices, rounded. Big box racks run lower than seed companies, and both change every spring.

## Checks

A script checked all 79 plants for every field, allowed values, sane ranges, valid dates and colors, text length, real plant ids in every claim, and agreement with the existing records. It found 0 errors. Every crop in the library was also run through the app's own fit rules in a 4 by 8 bed, a 5 gallon bucket, 5 and 10 gallon grow bags, a 12 inch clay pot, a planter box and a window box.

All 23 source links in the data were tested. Twenty opened for a script. Two journal pages and the Florida page turn scripts away, so open those in a browser. The Florida guide itself was read as a PDF. For the two journal papers, only the title and published summary details were checked, not the full text.
