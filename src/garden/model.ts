// The garden document. Everything is in inches on the ground plane: +x is right (east when north is
// up), +y is down the screen (south when north is up). Heights are inches above the ground.
import * as v from 'valibot';
import { isIsoDate } from '../domain/dates';
import { ClimateProfileSchema } from '../domain/climate/types';
import { DailyNormalsSchema } from '../domain/climate/normals';

export const SCHEMA = 9;
const Id = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,48}$/));
const Iso = v.pipe(v.string(), v.check(isIsoDate, 'expected YYYY-MM-DD'));
const Name = v.pipe(v.string(), v.maxLength(60));
const Inch = v.pipe(v.number(), v.minValue(-12_000), v.maxValue(12_000));
const Size = v.pipe(v.number(), v.minValue(1), v.maxValue(2400));
const Deg = v.pipe(v.number(), v.minValue(-360), v.maxValue(360));

export const SHAPES = ['rect', 'round', 'oval', 'pill', 'ell', 'you', 'hex', 'octagon', 'triangle', 'keyhole'] as const;
export type Shape = (typeof SHAPES)[number];

export const MATERIALS = ['cedar', 'weathered', 'painted', 'galvanized', 'corrugated', 'block', 'brick', 'stone', 'terracotta', 'glazed', 'plastic', 'bucket', 'fabric', 'barrel', 'mound'] as const;
export type Material = (typeof MATERIALS)[number];

export const BedSchema = v.object({
  id: Id,
  kind: v.literal('bed'),
  preset: v.string(),
  name: Name,
  shape: v.picklist(SHAPES),
  /** Centre on the ground plane. */
  x: Inch,
  y: Inch,
  rot: Deg,
  /** Outside width (local x), length (local y) and height. For round shapes w is the diameter. */
  w: Size,
  l: Size,
  h: v.pipe(v.number(), v.minValue(0), v.maxValue(60)),
  /** Arm width for L and U shapes, notch width for keyholes. */
  arm: v.optional(Size),
  material: v.picklist(MATERIALS),
  color: v.optional(v.string()),
  /** Depth of the box itself, when it stands on legs. */
  box: v.optional(v.pipe(v.number(), v.minValue(3), v.maxValue(60))),
  /** Already has its soil, so the shopping list leaves it out. */
  full: v.optional(v.boolean()),
  /** Open to the ground below, so roots can go deeper than the walls. */
  open: v.boolean(),
  note: v.optional(v.pipe(v.string(), v.maxLength(2000))),
});
export type Bed = v.InferOutput<typeof BedSchema>;

export const PROPS = ['trellis', 'aframe', 'arch', 'fence', 'shed', 'wall', 'tree', 'barrel', 'compost', 'bench', 'path', 'spigot', 'patio', 'railing'] as const;
export type PropKind = (typeof PROPS)[number];
export const PropSchema = v.object({
  id: Id,
  kind: v.literal('prop'),
  what: v.picklist(PROPS),
  name: Name,
  x: Inch,
  y: Inch,
  rot: Deg,
  w: Size,
  l: Size,
  h: v.pipe(v.number(), v.minValue(0), v.maxValue(960)),
  color: v.optional(v.string()),
});
export type Prop = v.InferOutput<typeof PropSchema>;

export const METHODS = ['indoor', 'direct', 'transplant', 'plant', 'bought'] as const;
export const WINDOWS = ['spring', 'fall', 'overwinter', 'perennial'] as const;
export const AnchorSchema = v.variant('kind', [
  v.object({
    kind: v.literal('auto'),
    window: v.picklist(WINDOWS),
    season: v.pipe(v.number(), v.integer(), v.minValue(1900), v.maxValue(2200)),
    round: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(52))),
    offsetDays: v.pipe(v.number(), v.integer(), v.minValue(-366), v.maxValue(366)),
  }),
  v.object({ kind: v.literal('pinned'), bedIn: Iso, bedOut: v.optional(Iso) }),
]);
export type Anchor = v.InferOutput<typeof AnchorSchema>;

export const PlantingSchema = v.object({
  id: Id,
  bedId: Id,
  plantId: Id,
  variety: v.optional(Name),
  /** Patch centre and size in the bed's own coordinates, inches. One big plant is a patch of one. */
  x: Inch,
  y: Inch,
  w: Size,
  l: Size,
  /** The gardener's own spacing, when it differs from the library. */
  spacing: v.optional(v.pipe(v.number(), v.minValue(0.5), v.maxValue(240))),
  /** The gardener's own days to maturity for this variety. */
  days: v.optional(v.pipe(v.number(), v.integer(), v.minValue(10), v.maxValue(2000))),
  method: v.picklist(METHODS),
  anchor: AnchorSchema,
  actual: v.optional(
    v.object({
      startedIndoors: v.optional(Iso),
      bedIn: v.optional(Iso),
      ended: v.optional(Iso),
      failed: v.optional(v.boolean()),
    }),
  ),
  /** The gardener overruled a refusal when planting this. */
  forced: v.optional(v.boolean()),
  note: v.optional(v.pipe(v.string(), v.maxLength(2000))),
});
export type Planting = v.InferOutput<typeof PlantingSchema>;

export const TownSchema = v.object({ ...ClimateProfileSchema.entries, daily: v.optional(DailyNormalsSchema) });
export type Town = v.InferOutput<typeof TownSchema>;

export const GardenSchema = v.object({
  schema: v.literal(SCHEMA),
  id: Id,
  name: Name,
  /** Compass bearing of the top of the plan: 0 means up is north. */
  north: Deg,
  year: v.pipe(v.number(), v.integer(), v.minValue(1900), v.maxValue(2200)),
  /** The town: frost dates, and day by day temperature, rain and thirst when we have them. */
  climate: TownSchema,
  beds: v.pipe(v.array(BedSchema), v.maxLength(200)),
  props: v.pipe(v.array(PropSchema), v.maxLength(200)),
  plantings: v.pipe(v.array(PlantingSchema), v.maxLength(3000)),
  /** Finished jobs: job id to the day it was done. */
  done: v.record(v.string(), Iso),
  /** What was picked. */
  picked: v.pipe(v.array(v.object({ id: Id, plantId: Id, bedId: v.optional(Id), on: Iso, oz: v.optional(v.number()), count: v.optional(v.number()) })), v.maxLength(5000)),
  people: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(30)),
});
export type Garden = v.InferOutput<typeof GardenSchema>;
export type Thing = Bed | Prop;

let seq = 0;
export function newId(prefix: string): string {
  seq = (seq + 1) % 1296;
  return `${prefix}-${Date.now().toString(36)}${seq.toString(36).padStart(2, '0')}${Math.floor(Math.random() * 1296).toString(36)}`;
}
