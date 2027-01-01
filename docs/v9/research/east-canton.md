# East Canton, Ohio: the built-in climate profile

Place: 40.787 N, 81.283 W. Data file: `src/domain/climate/east-canton.json`, built by
`node tools/climate/build-profile.mjs` with the code in `src/domain/climate/normals.ts`. Source:
the [Open-Meteo historical archive](https://open-meteo.com/en/docs/historical-weather-api), 1997 to
2026. It is a model reconstruction of past weather on a grid, not a thermometer in town. The cell
that answered is 40.81 N, 81.31 W at 356 m (1,168 ft). Web sources read on 2027-01-01.

Compared mainly with the weather station at Akron-Canton Airport (about 377 m), NOAA 1991 to 2020
normals:
[annual and freeze dates](https://www.ncei.noaa.gov/data/normals-annualseasonal/1991-2020/access/USW00014895.csv),
[monthly](https://www.ncei.noaa.gov/data/normals-monthly/1991-2020/access/USW00014895.csv).

## The short version

- **The grid is too kind about frost.** Against the airport, the typical last spring frost is 5 days
  early and the typical first fall frost 8 days late. The risky ends are worse: 12 days and 11 days.
- **Recommendation: correct it for East Canton.** Plan with the station's frost dates (below).
- Zone: the grid says 6a, the USDA map says 6b. Show 6b.
- Rain is close (within about 4%). Summer afternoons run about 2.5 F cool. Sunshine hours run high.

## Frost dates

"By this date in 10% of years" and so on. Spring: the last frost is over. Fall: the first has come.

| 32 F | 10% | 50% | 90% |
|---|---|---|---|
| Last spring frost, grid 1997-2026 | Apr 7 | Apr 19 | Apr 29 |
| Last spring frost, airport 1991-2020 | Apr 10 | Apr 24 | May 11 |
| First fall frost, grid | Oct 22 | Nov 3 | Nov 16 |
| First fall frost, airport | Oct 11 | Oct 26 | Nov 8 |

| 28 F | 10% | 50% | 90% |
|---|---|---|---|
| Last spring, grid | Mar 23 | Apr 6 | Apr 21 |
| Last spring, airport | Mar 29 | Apr 13 | Apr 30 |
| First fall, grid | Nov 5 | Nov 14 | Nov 29 |
| First fall, airport | Oct 26 | Nov 7 | Nov 21 |

Growing season (days between the 32 F frosts): grid 197 in the typical year (178 to 212 in eight
years out of ten), airport 184 (161 to 205).

The National Weather Service
[frost page for the same airport](https://www.weather.gov/cle/frost_freeze) gives averages of April
29 and October 19, later and earlier again than the NCEI medians, with records of a freeze as late as
June 11 (1972) and as early as September 21 (1956).

Comparing the same years (grid 1997-2020: Apr 16 and Nov 1) the gap is still there: 8 days in spring,
6 in fall. The usual reason is that a grid cell averages away the still, clear nights when open ground
cools fastest. A different model setting (`era5_seamless`) gave nearly the same frost dates, so the
choice of model is not the cause.

### Should the app correct for it?

**Yes, for East Canton.** Keep the data file as measured and apply the correction where the built-in
town is loaded, and say so on screen:

| Field | Data file | NCEI table | Use |
|---|---|---|---|
| lastFrost p50 | 04-19 | 04-24 | 04-26 |
| lastFrost p90 (9 years in 10 are past it) | 04-29 | 05-11 | 05-15 |
| firstFrost p50 | 11-03 | 10-26 | 10-21 |
| firstFrost p10 | 10-22 | 10-11 | 10-08 |

Changed 2027-01-01 after an expert tester found fall too generous. "Use" is counted straight from the
station's daily lows (NCEI daily summaries, USW00014895, 1991 to 2020, 30 full years), which lands
between the NCEI table and the Weather Service averages (April 29, October 19). The same count for
1997 to 2026 gives Apr 28, May 17, Oct 24 and Oct 10. A light frost (36 F in the shelter) comes sooner:
half the years by October 9, and in spring the last one is around May 10.

A single "nudge by a week" (`adjustFrost`) cannot do this, because the safe dates are off by more
than the typical ones. Set the four dates. The `pFrost32` and `pFrost28` arrays are uncorrected: read
them about a week later in spring and a week earlier in fall (or shift them when loading). For tender
plants this means the middle of May, which matches common local practice. A low spot along a creek can
be later still, so keep the gardener's own adjustment.

**Other towns: no automatic correction.** The size of the error depends on the site
(see `docs/v8/research/climate.md`: a city centre can be warmer than its grid cell).

## Hardiness zone

Grid: average coldest night of winter -21.1 C (-6.0 F), zone 6a. The
[USDA 2023 map](https://planthardiness.ars.usda.gov/) (built on
[1991-2020 data](https://planthardiness.ars.usda.gov/pages/map-creation)) puts ZIP 44730 in
**6b** (-5 to 0 F), read through [phzmapi.org](https://phzmapi.org/44730.json), a third-party copy of
the map data. The grid misses by 1 F at a band edge.

## Month by month (from the data file, inches and F)

| Month | Rain | ET0 | ET0 minus rain | Airport precipitation | Low / high (grid) | Low / high (airport) | Soil, morning |
|---|---|---|---|---|---|---|---|
| Jan | 2.17 | 0.96 | -1.21 | 2.92 | 20 / 35 | 20 / 36 | 31 |
| Feb | 1.88 | 1.30 | -0.58 | 2.44 | 21 / 38 | 22 / 39 | 31 |
| Mar | 3.23 | 2.41 | -0.83 | 3.23 | 30 / 49 | 29 / 48 | 36 |
| Apr | 4.10 | 3.53 | -0.56 | 3.86 | 40 / 60 | 40 / 62 | 46 |
| May | 4.42 | 4.56 | 0.14 | 4.13 | 50 / 69 | 50 / 72 | 55 |
| Jun | 4.20 | 5.27 | 1.07 | 4.43 | 60 / 78 | 59 / 80 | 65 |
| Jul | 3.75 | 5.57 | 1.82 | 4.14 | 64 / 82 | 63 / 84 | 69 |
| Aug | 3.47 | 4.88 | 1.41 | 3.61 | 63 / 80 | 62 / 83 | 67 |
| Sep | 3.27 | 3.77 | 0.49 | 3.50 | 57 / 74 | 55 / 76 | 62 |
| Oct | 3.22 | 2.59 | -0.63 | 3.34 | 46 / 62 | 44 / 63 | 51 |
| Nov | 2.76 | 1.54 | -1.22 | 3.08 | 35 / 49 | 34 / 51 | 41 |
| Dec | 2.79 | 0.97 | -1.82 | 2.89 | 26 / 39 | 26 / 40 | 34 |

"Rain" is liquid only; the airport column includes melted snow, so compare it from April to October.

**Summer water gap:** June to August, plants want about **4.3 in more than falls** (1.1 in June,
1.8 in July, 1.4 in August); May to September, about 4.9 in. With the airport's rain it would be about
3.5 in for June to August. ET0 is the water use of mown grass: a full tomato bed can use somewhat
more, a seedling bed much less, and these are averages that hide dry fortnights. No independent ET0
figure for the county was checked.

**Sunshine:** the grid gives 11.8 hours a day in July and 4.4 in December. A
[private climate summary for Akron-Canton](https://www.climates.com/USA/PDF/OH006USA.pdf) gives about
9.2 and 2.6 hours (62% and 28% of daylight). Treat `sunHours` as high by about 2 hours. Do not use it
to judge shade.

## Soil temperature (morning, near 2 in)

From the model's top layer (0 to 7 cm), mean of 6 to 9 am.

| Soil reaches | Average-day curve | First 7-day average at or above it: early / typical / late year | Falls back below (average-day curve) |
|---|---|---|---|
| 45 F | Apr 14 | Mar 10 / Apr 7 / Apr 15 | Nov 2 |
| 50 F | May 1 | Apr 1 / Apr 22 / May 6 | Oct 18 |
| 60 F | May 30 | May 11 / May 26 / Jun 6 | Sep 21 |
| 65 F | Jun 16 | May 29 / Jun 11 / Jun 24 | Sep 3 |

"Early" and "late" are the 10% and 90% years. The first warm week usually comes before the average
curve gets there, so neither is a promise. **Not checked against a measured soil series.** The nearest
is Ohio State's network station at Wooster, about 35 miles west
([CFAES weather system](https://weather.cfaes.osu.edu/)). A raised bed or pot warms and cools faster
than the ground this describes.

For towns whose download has no soil data, `estimateSoilF` follows air temperature with a lag. Fitted
to this data it is off by 2.1 F on a typical day (root mean square 3.0 F). It has not been tested
anywhere else.

## Ohio State Extension

No Stark County frost table or planting calendar from OSU Extension was found. A statewide tomato
sheet, [HYG-1624](https://ohioline.osu.edu/factsheet/hyg-1624), dates planting from central Ohio and
says northern Ohio runs about a week later. The
[Stark County office](https://stark.osu.edu/) is the place to ask.

## Soil and drainage near East Canton

These are the common upland soils of the region, not a survey of any yard. Look up an address in
[Web Soil Survey](https://websoilsurvey.nrcs.usda.gov/).

- [Canfield silt loam](https://soilseries.sc.egov.usda.gov/OSD_Docs/C/CANFIELD.html): moderately well
  drained, a dense layer (fragipan) 15 to 30 in down, water perched 10 to 21 in down from November to
  April in normal years, often very strongly to strongly acid unless limed.
- [Wooster silt loam](https://soilseries.sc.egov.usda.gov/OSD_Docs/W/WOOSTER.html): well drained, the
  dense layer deeper (18 to 40 in), acid below the surface unless limed.

For the app: suggest a soil test before liming, expect slow-drying spring ground in flat spots, and
note that raised beds help. Blueberries want pH 4.5 to 5.5
([HYG-1422](https://ohioline.osu.edu/factsheet/HYG-1422)), most vegetables about 6.0 to 6.8
([HYG-1611](https://ohioline.osu.edu/factsheet/hyg-1611)).

## Deer and groundhogs

- Stark County deer numbers are described as
  [stable in rural areas and growing in more urban ones](https://u.osu.edu/cityextension/2020/09/29/oh-deer-how-to-keep-your-yard-from-becoming-a-buffet)
  (OSU Extension, 2020). They feed at dawn, dusk and overnight. A physical fence needs to be at least
  8 ft ([OSU wildlife slides, 2023](https://u.osu.edu/wildside/files/2023/09/Wildlife-Mgt-in-Fruits-and-Veggies-FSR-2023.pdf)).
- Groundhogs are out by day and hibernate October to February (same OSU slides). A fence about 4 ft
  tall, buried 12 in, keeps most out; a low electric wire outside stops climbers
  ([University of Maryland Extension](https://extension.umd.edu/resource/groundhogs)).
- No count of either animal for the East Canton area was found.

## Pest timing (statewide, not local records)

| Pest | When | Source |
|---|---|---|
| Striped cucumber beetle | First in spring; mating and egg laying mid-May; feeds into fall | [OSU fact sheet](https://cfaes.osu.edu/fact-sheet/cucumber-beetles-cucurbits-identification-damage-and-strategies-control) |
| Spotted cucumber beetle | Arrives later from the south, peaks in midsummer | same |
| Squash vine borer | Moths usually June, after about 1,000 degree days (base 50 F), around first squash flowers; have traps out late May | [OSU fact sheet](https://cfaes.osu.edu/fact-sheet/squash-vine-borer-damage-and-management-what-look-and-when-act) |
| Japanese beetle | Adults last week of June through July | [Ohioline ENT-46](https://ohioline.osu.edu/factsheet/ENT-46) |
| Hornworms | Moths May or June; big caterpillars noticed late summer | [OSU fact sheet](https://cfaes.osu.edu/fact-sheet/giant-caterpillars) |

## Method notes

- Each day in the file is the mean of the 15 days around it over all 30 years.
- `pFrost32[day]`: in the spring half, the share of years with a 32 F low on or after that day; in
  the fall half, on or before it. `pFrost28` is the same at 28 F. There are 29 full winters in 30
  calendar years.
- Rain is `rain_sum`, snow left out. February 29 is folded into February 28.
- The last days of 2026 were only just in the archive when it was built and may be revised slightly.
- The app's profile download uses the last 30 complete years and, in the first ten days of January,
  stops a year earlier; this file uses 1997 to 2026.
