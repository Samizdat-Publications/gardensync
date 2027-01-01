// What people actually own, in the sizes stores actually sell. Every size can be changed to the inch.
import type { Bed, Material, Prop, PropKind, Shape } from './model';

export interface BedPreset {
  id: string;
  label: string;
  /** How a person would describe it in the store. */
  plain: string;
  group: 'Raised beds' | 'Metal' | 'Pots and bags' | 'In the ground';
  shape: Shape;
  material: Material;
  sizes: { label: string; w: number; l: number; h: number; arm?: number }[];
  open: boolean;
  /** Which of the sizes to offer first, when it is not the first on the list. */
  usual?: number;
  materials?: Material[];
}

export const BED_PRESETS: BedPreset[] = [
  { id: 'wood-bed', label: 'Wood raised bed', plain: 'Boards screwed to corner posts', group: 'Raised beds', shape: 'rect', material: 'weathered', materials: ['cedar', 'weathered', 'painted'], open: true,
    sizes: [{ label: '4 by 8 ft', w: 96, l: 48, h: 11 }, { label: '4 by 4 ft', w: 48, l: 48, h: 11 }, { label: '3 by 6 ft', w: 72, l: 36, h: 11 }, { label: '2 by 8 ft', w: 96, l: 24, h: 11 }, { label: '4 by 12 ft', w: 144, l: 48, h: 11 }, { label: '3 by 3 ft', w: 36, l: 36, h: 11 }] },
  { id: 'planter-box', label: 'Planter box', plain: 'A long narrow box with a bottom', group: 'Raised beds', shape: 'rect', material: 'weathered', materials: ['cedar', 'weathered', 'painted', 'plastic'], open: false,
    sizes: [{ label: '1 by 3 ft', w: 36, l: 12, h: 10 }, { label: '1 by 4 ft', w: 48, l: 12, h: 10 }, { label: '2 by 4 ft', w: 48, l: 24, h: 16 }] },
  { id: 'table-bed', label: 'Waist-high bed', plain: 'A raised box on legs', group: 'Raised beds', shape: 'rect', material: 'cedar', materials: ['cedar', 'weathered', 'painted'], open: false,
    sizes: [{ label: '2 by 4 ft', w: 48, l: 24, h: 31 }, { label: '2 by 6 ft', w: 72, l: 24, h: 31 }] },
  { id: 'l-bed', label: 'L-shaped bed', plain: 'Fits a corner', group: 'Raised beds', shape: 'ell', material: 'weathered', materials: ['cedar', 'weathered', 'painted', 'corrugated'], open: true,
    sizes: [{ label: '8 by 8 ft', w: 96, l: 96, h: 11, arm: 36 }, { label: '6 by 6 ft', w: 72, l: 72, h: 11, arm: 30 }] },
  { id: 'u-bed', label: 'U-shaped bed', plain: 'Stand in the middle, reach everything', group: 'Raised beds', shape: 'you', material: 'weathered', materials: ['cedar', 'weathered', 'painted', 'corrugated'], open: true,
    sizes: [{ label: '8 by 6 ft', w: 96, l: 72, h: 17, arm: 30 }] },
  { id: 'corner-bed', label: 'Corner bed', plain: 'A triangle for a fence corner', group: 'Raised beds', shape: 'triangle', material: 'weathered', materials: ['cedar', 'weathered', 'painted'], open: true,
    sizes: [{ label: '5 by 5 ft', w: 60, l: 60, h: 11 }] },
  { id: 'hex-bed', label: 'Six-sided bed', plain: 'A hexagon kit', group: 'Raised beds', shape: 'hex', material: 'cedar', materials: ['cedar', 'weathered', 'painted'], open: true,
    sizes: [{ label: '4 ft across', w: 48, l: 42, h: 11 }, { label: '6 ft across', w: 72, l: 62, h: 11 }] },
  { id: 'keyhole-bed', label: 'Keyhole bed', plain: 'Round, with a notch to stand in', group: 'Raised beds', shape: 'keyhole', material: 'stone', materials: ['stone', 'brick', 'block', 'corrugated'], open: true,
    sizes: [{ label: '6 ft across', w: 72, l: 72, h: 20, arm: 20 }] },
  { id: 'block-bed', label: 'Concrete block bed', plain: 'Cinder blocks, dry stacked', group: 'Raised beds', shape: 'rect', material: 'block', materials: ['block', 'brick', 'stone'], open: true,
    sizes: [{ label: '4 by 8 ft inside', w: 112, l: 64, h: 8 }] },
  { id: 'stock-tank', label: 'Oval stock tank', plain: 'The farm store kind', group: 'Metal', shape: 'pill', material: 'galvanized', open: false,
    sizes: [{ label: '2 by 4 ft', w: 48, l: 24, h: 24 }, { label: '2 by 6 ft', w: 72, l: 24, h: 24 }, { label: '3 by 6 ft', w: 72, l: 36, h: 24 }, { label: '2 by 3 ft', w: 36, l: 24, h: 24 }] },
  { id: 'round-tank', label: 'Round stock tank', plain: 'A round trough', group: 'Metal', shape: 'round', material: 'galvanized', open: false,
    sizes: [{ label: '3 ft', w: 36, l: 36, h: 24 }, { label: '4 ft', w: 48, l: 48, h: 24 }, { label: '2 ft', w: 24, l: 24, h: 18 }] },
  { id: 'metal-bed', label: 'Corrugated metal bed', plain: 'The bolt-together kit with round corners', group: 'Metal', shape: 'pill', material: 'corrugated', open: true,
    sizes: [{ label: '4 by 8 ft', w: 96, l: 48, h: 17 }, { label: '2.5 by 4 ft', w: 48, l: 30, h: 17 }, { label: '3.5 by 6.5 ft', w: 78, l: 42, h: 17 }, { label: '2 by 8 ft', w: 96, l: 24, h: 17 }] },
  { id: 'metal-rect', label: 'Square metal bed', plain: 'Corrugated sides in a wood frame', group: 'Metal', shape: 'rect', material: 'corrugated', open: true,
    sizes: [{ label: '4 by 8 ft', w: 96, l: 48, h: 24 }, { label: '4 by 6 ft', w: 72, l: 48, h: 24 }, { label: '4 by 4 ft', w: 48, l: 48, h: 24 }] },
  { id: 'bucket', label: '5 gallon bucket', plain: 'With holes drilled in the bottom', group: 'Pots and bags', shape: 'round', material: 'bucket', open: false,
    sizes: [{ label: '5 gallon', w: 12, l: 12, h: 14.5 }, { label: '3.5 gallon', w: 12, l: 12, h: 11 }] },
  { id: 'clay-pot', label: 'Clay pot', plain: 'Terracotta, dries out fast', group: 'Pots and bags', shape: 'round', material: 'terracotta', materials: ['terracotta', 'glazed', 'plastic'], open: false,
    sizes: [{ label: '12 in', w: 12, l: 12, h: 11 }, { label: '8 in', w: 8, l: 8, h: 7.5 }, { label: '16 in', w: 16, l: 16, h: 14 }, { label: '20 in', w: 20, l: 20, h: 18 }] },
  { id: 'big-pot', label: 'Large planter', plain: 'A big glazed or plastic pot', group: 'Pots and bags', shape: 'round', material: 'glazed', materials: ['glazed', 'plastic', 'terracotta'], open: false,
    sizes: [{ label: '24 in', w: 24, l: 24, h: 20 }, { label: '30 in', w: 30, l: 30, h: 22 }, { label: '18 in', w: 18, l: 18, h: 16 }] },
  { id: 'grow-bag', label: 'Fabric grow bag', plain: 'Black or tan felt with handles', group: 'Pots and bags', shape: 'round', material: 'fabric', open: false, usual: 2,
    sizes: [{ label: '5 gallon', w: 12, l: 12, h: 10 }, { label: '7 gallon', w: 14, l: 14, h: 12 }, { label: '10 gallon', w: 16, l: 16, h: 12 }, { label: '15 gallon', w: 18, l: 18, h: 14 }, { label: '25 gallon', w: 21, l: 21, h: 17 }] },
  { id: 'barrel', label: 'Half whiskey barrel', plain: 'Oak staves, two hoops', group: 'Pots and bags', shape: 'round', material: 'barrel', open: false,
    sizes: [{ label: '26 in', w: 26, l: 26, h: 17 }, { label: '20 in', w: 20, l: 20, h: 13 }] },
  { id: 'window-box', label: 'Window box', plain: 'On a rail or sill', group: 'Pots and bags', shape: 'rect', material: 'plastic', materials: ['plastic', 'cedar', 'painted'], open: false,
    sizes: [{ label: '24 in', w: 24, l: 8, h: 7 }, { label: '36 in', w: 36, l: 8, h: 7 }] },
  { id: 'row', label: 'In-ground plot', plain: 'Tilled or no-dig, straight in the yard', group: 'In the ground', shape: 'rect', material: 'mound', open: true,
    sizes: [{ label: '4 by 10 ft', w: 120, l: 48, h: 3 }, { label: '10 by 20 ft', w: 240, l: 120, h: 2 }, { label: '2.5 by 12 ft row', w: 144, l: 30, h: 4 }] },
];

export function presetById(id: string): BedPreset {
  return BED_PRESETS.find((p) => p.id === id) ?? BED_PRESETS[0]!;
}

export function bedFromPreset(p: BedPreset, size: number, at: { x: number; y: number }, id: string, name: string, material?: Material): Bed {
  const s = p.sizes[size] ?? p.sizes[0]!;
  return {
    id, kind: 'bed', preset: p.id, name, shape: p.shape, x: at.x, y: at.y, rot: 0, w: s.w, l: s.l, h: s.h,
    ...(s.arm ? { arm: s.arm } : {}), material: material ?? p.material, open: p.open,
  };
}

export interface PropPreset { what: PropKind; label: string; plain: string; w: number; l: number; h: number }
export const PROP_PRESETS: PropPreset[] = [
  { what: 'aframe', label: 'A-frame trellis', plain: 'For beans, peas and cucumbers', w: 60, l: 36, h: 66 },
  { what: 'trellis', label: 'Flat trellis', plain: 'Wire panel on two posts', w: 48, l: 2, h: 66 },
  { what: 'arch', label: 'Cattle panel arch', plain: 'Squash and beans climb over it', w: 50, l: 60, h: 78 },
  { what: 'barrel', label: 'Rain barrel', plain: '55 gallons off the downspout', w: 24, l: 24, h: 36 },
  { what: 'compost', label: 'Compost bin', plain: 'For scraps, leaves and weeds', w: 42, l: 42, h: 36 },
  { what: 'bench', label: 'Potting bench', plain: 'A table to work at', w: 48, l: 22, h: 34 },
  { what: 'fence', label: 'Fence', plain: 'Keeps deer out, and casts shade', w: 144, l: 3, h: 60 },
  { what: 'shed', label: 'Shed', plain: 'Shades whatever is behind it', w: 120, l: 96, h: 108 },
  { what: 'wall', label: 'House wall', plain: 'Shades one side, warms the other', w: 240, l: 12, h: 132 },
  { what: 'patio', label: 'Patio', plain: 'Concrete or slabs to stand pots on', w: 144, l: 96, h: 1 },
  { what: 'railing', label: 'Railing', plain: 'For a deck, porch or balcony', w: 96, l: 4, h: 36 },
  { what: 'tree', label: 'Tree', plain: 'Set its height and spread', w: 180, l: 180, h: 300 },
  { what: 'path', label: 'Stepping stones', plain: 'Somewhere to stand', w: 72, l: 20, h: 1 },
];
export function propFromPreset(p: PropPreset, at: { x: number; y: number }, id: string): Prop {
  return { id, kind: 'prop', what: p.what, name: p.label, x: at.x, y: at.y, rot: 0, w: p.w, l: p.l, h: p.h };
}
