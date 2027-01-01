// The live forecast for the garden's town. Everything works without it; it only sharpens the advice.
import { computed, effect, signal } from '@preact/signals';
import { fetchWeather } from '../platform/weather';
import type { Weather } from '../science/water';
import { garden, today } from './store';

export const forecast = signal<Weather[] | null>(null);
const spot = computed(() => { const p = garden.value.climate.place; return p ? `${p.lat.toFixed(2)},${p.lon.toFixed(2)}` : ''; });
export function watchWeather(): void {
  effect(() => {
    const s = spot.value;
    forecast.value = null;
    if (!s) return;
    const [lat, lon] = s.split(',').map(Number) as [number, number];
    void fetchWeather(lat, lon).then((w) => { if (spot.peek() === s) forecast.value = w && w[0] && Math.abs(w[0].day - today.value) < 9 ? w : null; });
  });
}
export const now = computed(() => forecast.value?.find((w) => w.day === today.value) ?? null);
/** The next night cold enough to matter, in the coming week. */
export const coldNight = computed(() => forecast.value?.filter((w) => w.day >= today.value).slice(0, 7).find((w) => w.minF <= 36) ?? null);
