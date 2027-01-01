// Words every gardener uses and nobody else does, each with one plain line. Shown where they are read.
const WORDS: [RegExp, string][] = [
  [/\bhoverfl(?:y|ies)\b/i, 'Small striped flies that hang in the air like tiny helicopters. Their young eat aphids by the hundred.'],
  [/\blacewings?\b/i, 'Pale green insects with see-through wings. Their young eat aphids and other small pests.'],
  [/\baphids?\b/i, 'Tiny soft bugs, green or black, that crowd onto new growth and suck the sap.'],
  [/\bthrips\b/i, 'Insects thinner than a grain of rice. They scrape leaves and leave silvery streaks.'],
  [/\b(?:glasshouse |greenhouse )?whitefl(?:y|ies)\b/i, 'Tiny white insects under the leaves. They fly up in a cloud when you brush the plant.'],
  [/\bbare[- ]root\b/i, 'Sold as roots with no pot and no soil, while the plant is asleep. Cheaper, and only around in early spring.'],
  [/\b(?:onion sets|firm sets|plant sets|sets)\b(?=[,.]|$| (?:in|an?|about|of)\b)/i, 'Baby onion bulbs, started last year. They grow on faster than seed.'],
  [/\bsuckers\b/i, 'The shoots that grow in the elbow between the stem and a leaf branch. Snap them off while they are small.'],
  [/\bthin(?:ned)? (?:them|to|out|the|when)\b/i, 'Pull out the extra seedlings, so the ones left have room to grow.'],
  [/\bbolt(?:s|ed|ing)?\b/i, 'Send up a flower stalk, usually because of heat. The leaves turn bitter.'],
  [/\bslips\b/i, 'Rooted shoots cut from a sweet potato. You plant those, not the potato.'],
  [/\bcrowns?\b/i, 'The heart of the plant, where the roots meet the buds.'],
  [/\bdormant\b/i, 'Asleep for the winter. It wakes up when it is planted and the days warm.'],
  [/\bscapes?\b/i, 'The curly flower stalk garlic sends up in June. Good to eat.'],
  [/\bcattle panel\b/i, 'A stiff wire fence panel 16 feet long, from a farm supply store.'],
  [/\bharden(?:ing)?(?: them| it)? off\b/i, 'Getting seedlings used to sun and wind, a little longer outside each day for a week.'],
  [/\bnematodes?\b/i, 'Worms too small to see that live in the soil and damage roots.'],
  [/\blimonene\b/i, 'The smell of citrus peel. Some insects keep away from it.'],
  [/\bwindbreak\b/i, 'Anything that takes the force out of the wind: a fence, a hedge, a row of tall plants.'],
];
export interface Bit { text: string; means?: string }
/** The text in pieces, with the first garden word of each kind marked. */
export function plainly(text: string): Bit[] {
  const hits: { at: number; end: number; means: string }[] = [];
  for (const [re, means] of WORDS) {
    const m = re.exec(text);
    if (m && !hits.some((h) => m.index < h.end && m.index + m[0].length > h.at)) hits.push({ at: m.index, end: m.index + m[0].length, means });
  }
  if (!hits.length) return [{ text }];
  hits.sort((a, b) => a.at - b.at);
  const out: Bit[] = [];
  let i = 0;
  for (const h of hits) {
    if (h.at > i) out.push({ text: text.slice(i, h.at) });
    out.push({ text: text.slice(h.at, h.end), means: h.means });
    i = h.end;
  }
  if (i < text.length) out.push({ text: text.slice(i) });
  return out;
}
