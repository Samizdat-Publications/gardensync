# Decisions for version 9

Made by Claude on Stewart's standing word of 2027-01-01 ("make decisions and if I don't like them I'll
tell you to change it") unless marked (S). Anything here can be changed.

| | Decision | Why |
|---|---|---|
| 1 | Start from an empty page; keep only the plant records, climate maths and sowing windows | (S) for the fresh start. Those three are checked facts, not look |
| 2 | One 3D garden fills the screen; everything else is a panel beside it | The garden is the product. Forms about a garden are what every rival has |
| 3 | Plants are paintings standing in the 3D garden, not models and not icons | Reads as a real garden, loads fast, and looks like nobody else's |
| 4 | Paintings come from Nano Banana 3 inside Antigravity | (S) |
| 5 | Three steps are the whole navigation: Beds, Plants, My year | The order people work in: where, then what, then when |
| 6 | The year is a wooden ruler along the bottom | One handle for time everywhere; the garden answers it |
| 7 | A bad spot moves the plant to the nearest good one and says why; "Plant it anyway" overrules | (S) for the refusal. Dale (the expert in the concept) needs the override |
| 8 | Crimson means only "do this next" or "no" | One loud color keeps its meaning |
| 9 | Text never under 16 px, every tool has a word under it | Ruth (76, iPad, reading glasses) in the concept |
| 10 | No assistant, no keys, no share links in 9.0 | 8.x's assistant needed the gardener's own paid key. The app should know the answers itself. Files cover moving a garden |
| 11 | Inches only in 9.0 | (S) asked for inches. Metric is the first thing to add if people abroad use it |
| 12 | Size budget: 350 KB for what opens the page, 390 KB in all, gzipped scripts | Raised from 370 in all on 2027-01-01 when the year view grew. Opening weight is what people feel |
| 13 | Harvests are written down by crop and bed, one line | Came out of the expert's play test |
| 14 | Weather records are fetched once per town and kept with the garden | Works offline; the weather service allows about one town a minute |
| 15 | The garden watches its own frame times and eases off in four steps (`src/world/pace.ts`); the last step holds still and draws one sharp picture at rest | Without a graphics card it ran at 7 frames a second and never stopped. |
| 16 | End-to-end tests run three at a time on this PC | Every page waits its turn for the one graphics card. With more at once, and a game beside them, WebKit stood still for 15 seconds. |
