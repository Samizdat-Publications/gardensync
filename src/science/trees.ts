// What a tree does to the soil around it. Shade is worked out with everything else that stands in the
// way; this is the part nobody sees. Sources are in docs/v9/research/extension-numbers.md.
import type { Bed, Garden, Prop } from '../garden/model';

/** Crops that black walnut roots can wilt and kill (Michigan State University Extension). */
const WALNUT_KILLS = new Set(['asparagus', 'cabbage', 'eggplant', 'pea', 'pepper', 'hot-pepper', 'potato', 'rhubarb', 'tomato', 'cherry-tomato']);
export const isWalnut = (p: Pick<Prop, 'what' | 'name'>) => p.what === 'tree' && /walnut/i.test(p.name);

export type RootTrouble = { tree: Prop; what: 'walnut' | 'under' | 'near' };
/** Roots that reach this spot. Pots and boxes with a bottom keep them out. */
export function rootsAt(g: Garden, bed: Bed, plantId: string, x: number, y: number): RootTrouble | null {
  if (!bed.open) return null;
  let near: RootTrouble | null = null;
  for (const tree of g.props) {
    if (tree.what !== 'tree') continue;
    const d = Math.hypot(tree.x - x, tree.y - y), r = Math.max(tree.w, tree.l) / 2;
    if (isWalnut(tree) && WALNUT_KILLS.has(plantId) && d <= Math.max(tree.h, r * 1.5)) return { tree, what: 'walnut' };
    if (d <= r) near = { tree, what: 'under' };
    else if (d <= r * 1.5 && !near) near = { tree, what: 'near' };
  }
  return near;
}
