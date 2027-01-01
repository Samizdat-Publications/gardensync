// The growing body of each plant: size, appetite, flowers and friends. Data: domain/plants/body.json.
import bodyJson from '../domain/plants/body.json';
import { PLANTS_BY_ID } from '../domain/plants/library';
import type { Plant } from '../domain/plants/schema';

export type Visitor = 'honey-bees' | 'bumble-bees' | 'native-bees' | 'hoverflies' | 'lady-beetles' | 'parasitic-wasps' | 'lacewings' | 'butterflies' | 'hummingbirds';
export type StartWay = 'seed-indoors' | 'seed-outdoors' | 'store-plant' | 'division-or-set';
export type HelpJob = 'pollination' | 'predators' | 'trap' | 'repel' | 'nitrogen' | 'ground-cover' | 'shade' | 'support';

export interface Help { job: HelpJob; target: string | string[]; evidence: 'tested' | 'traditional'; note: string; url?: string }
export interface Body {
  heightIn: number;
  spreadIn: number;
  spacingIn: number;
  rowIn?: number;
  habit: 'upright' | 'bush' | 'rosette' | 'clump' | 'climber' | 'sprawler' | 'mat' | 'tree-form' | 'root-top';
  daysToFullSize: number;
  growth: 'fast-early' | 'steady' | 'late';
  density: number;
  sunHours: { min: number; good: number };
  shadeGain: boolean;
  rootDepthIn: number;
  minSoilDepthIn: number;
  minGallons: number;
  plantsPerPot: number;
  kc: [number, number, number];
  flowers: null | {
    startDay: number | string;
    endDay: number | string;
    needsBees: 'yes' | 'helps' | 'no';
    nectar: number;
    pollen: number;
    feeds: Visitor[];
  };
  helps: Help[];
  startFrom: { best: StartWay; beginner: StartWay; why: string; seedPacketUsd: number; seedsPerPacket: number; storePlantUsd: number };
  color: { leaf: string; flower: string | null; fruit: string | null };
  new?: boolean;
}

export const BODIES = bodyJson as unknown as Record<string, Body>;

/** A crop as the rest of the app sees it: the sourced record and the body together. */
export interface Crop { id: string; plant: Plant; body: Body }
const memo = new Map<string, Crop>();
export function crop(id: string): Crop | undefined {
  let c = memo.get(id);
  if (!c) {
    const plant = PLANTS_BY_ID.get(id);
    const body = BODIES[id];
    if (!plant || !body) return undefined;
    memo.set(id, (c = { id, plant, body }));
  }
  return c;
}
export function allCrops(): Crop[] {
  return [...PLANTS_BY_ID.keys()].map(crop).filter((c): c is Crop => c !== undefined);
}
