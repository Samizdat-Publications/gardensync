/**
 * How hard to draw. 0 is everything; each step up gives something away until a slow machine keeps up.
 * The last one holds still when nothing happens, and then draws one sharp picture to look at.
 */
export const EASE = [
  { ratio: 2, shadow: 2048, shadowEvery: 1, still: false },
  { ratio: 1.25, shadow: 2048, shadowEvery: 3, still: false },
  { ratio: 0.85, shadow: 1024, shadowEvery: 4, still: false },
  { ratio: 0.6, shadow: 1024, shadowEvery: 6, still: true },
] as const;
const LAST = EASE.length - 1;

/** What a browser calls its drawing when there is no graphics card behind it. */
export const NO_CARD = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/**
 * Watches how long frames really take and says when to ease off, or that there is room again. It goes by
 * the middle frame of a couple of dozen, so a picture being loaded does not count as a slow machine.
 */
export class Pace {
  level = 0;
  /** A step that was tried again and failed again is not tried a third time. */
  private floor = 0;
  private seen: number[] = [];
  private good = 0;
  private since = Infinity;

  /** One drawn frame took this many milliseconds. True when the level changed. */
  note(ms: number): boolean {
    // Longer than this is a hidden tab or a sleeping laptop, not a slow one.
    if (!(ms > 0) || ms > 2000) return false;
    this.seen.push(ms);
    this.since++;
    // This slow is no hiccup: do not wait for two dozen of them.
    if (this.level < LAST && this.seen.length >= 6 && this.seen.slice(-6).every((x) => x > 200)) return this.drop(LAST);
    if (this.seen.length < 24) return false;
    const mid = [...this.seen].sort((a, b) => a - b)[12]!;
    this.seen = [];
    // 33 ms is a phone saving its battery, and fine.
    if (mid > 45 && this.level < LAST) {
      if (this.since < 200) this.floor = this.level + 1;
      return this.drop(Math.min(LAST, this.level + (mid > 110 ? 2 : 1)));
    }
    this.good = mid < 24 ? this.good + 1 : 0;
    if (this.good < 25 || this.level <= this.floor) return false;
    this.level--;
    this.good = 0;
    this.since = 0;
    return true;
  }

  private drop(to: number): true {
    this.level = to;
    this.seen = [];
    this.good = 0;
    this.since = Infinity;
    return true;
  }
}
