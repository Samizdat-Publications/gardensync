// The spring top-up: an inch of compost on every bed that is being planted and already has its soil.
import type { Bed } from '../garden/model';
import { polyArea, soilOutline } from '../garden/shapes';
import type { Site } from '../garden/site';

export function compostFor(site: Site, isNew: (b: Bed) => boolean = (b) => !b.full): { beds: Bed[]; feet: number; bags: number } {
  const beds = [...site.beds.values()].filter((b) => (site.byBed.get(b.id)?.length ?? 0) > 0 && (!isNew(b) || (b.open && b.material === 'mound')));
  const feet = beds.reduce((n, b) => n + polyArea(soilOutline(b)) / 1728, 0);
  return { beds, feet, bags: feet > 0 ? Math.max(1, Math.ceil(feet - 0.05)) : 0 };
}
