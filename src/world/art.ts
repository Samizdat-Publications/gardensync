// Loads the paintings. Surfaces load once; plant atlases load when a plant first appears.
import * as THREE from 'three';
import spriteJson from './sprites.json';

export interface Frame { u: [number, number]; v: [number, number]; ar: number; stem: number; foot: number }
export interface Sheet { frames: Frame[] }
/** Clear pixels round each figure, as in tools/art/slice.py. */
const PAD = 8;
/** Four numbers a figure: width, height, stem, foot. They stand in a row on one line, so the rest follows. */
function sheet(row: readonly number[]): Sheet {
  const at = [0, 4, 8, 12];
  const W = at.reduce((n, i) => n + row[i]! + 2 * PAD, 0), H = Math.max(...at.map((i) => row[i + 1]!)) + 2 * PAD;
  let x = -PAD;
  return { frames: at.map((i) => {
    const [w, h, stem, foot] = row.slice(i, i + 4) as [number, number, number, number];
    x += 2 * PAD;
    const u: [number, number] = [x / W, (x + w) / W];
    x += w;
    return { u, v: [PAD / H, (PAD + h) / H], ar: w / h, stem: stem / 1000, foot: foot / 1000 };
  }) };
}
export const SPRITES: Record<string, Sheet> = Object.fromEntries(Object.entries(spriteJson as Record<string, number[]>).map(([id, row]) => [id, sheet(row)]));

const BASE = `${import.meta.env.BASE_URL}art/`;
export const harvestUrl = (id: string) => `${BASE}harvest/${id}.webp`;
export const thingUrl = (id: string) => `${BASE}things/${id}.webp`;

/** A flat stand-in while a picture loads, close to its average color so nothing flashes. */
const FLAT: Record<string, string> = {
  lawn: '#7f9a46', mulch: '#6a4a34', leaves: '#8a8040', soil: '#4a3a2e', weathered: '#a49a8c', cedar: '#b07a4c', painted: '#e4e0d4',
  galvanized: '#a9b0b3', corrugated: '#a9b0b3', terracotta: '#c0714a', fabric: '#33343a', block: '#a8a59e', brick: '#dddddd', stone: '#9c9284',
  straw: '#cbb06c', flagstone: '#a19a8a', siding: '#8a3f34',
};

export class Art {
  private textures = new Map<string, THREE.Texture>();
  signFont = '"Besley Variable", Georgia, serif';
  constructor(private onLoad: () => void, private anisotropy: number) {}

  /** A tiling surface. */
  tex(name: string): THREE.Texture {
    let t = this.textures.get(name);
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    const g = c.getContext('2d')!;
    g.fillStyle = FLAT[name] ?? '#999';
    g.fillRect(0, 0, 4, 4);
    t = new THREE.Texture(c as unknown as HTMLImageElement);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.anisotropy;
    t.needsUpdate = true;
    this.textures.set(name, t);
    const keep = t;
    const get = (tries: number): void => {
      new THREE.ImageLoader().load(`${BASE}tex/${name}.webp`, (img) => {
        keep.dispose();
        keep.image = img;
        keep.needsUpdate = true;
        this.onLoad();
      }, undefined, () => { if (tries > 0) setTimeout(() => get(tries - 1), 1500); });
    };
    get(3);
    return t;
  }

  /** A picture that did not arrive is asked for again, so that a plant is never left out of the garden by a bad signal. */
  private fetch(path: string): THREE.Texture {
    const t = new THREE.Texture();
    const get = (tries: number): void => {
      new THREE.ImageLoader().load(BASE + path, (img) => { t.image = img; t.needsUpdate = true; this.onLoad(); }, undefined,
        () => { if (tries > 0) setTimeout(get, 1500 * (5 - tries), tries - 1); });
    };
    get(4);
    return t;
  }

  /** One plant's growth pictures. */
  sheet(id: string): THREE.Texture {
    const key = `plant:${id}`;
    let t = this.textures.get(key);
    if (!t) {
      t = this.fetch(`plants/${id}.webp`);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.flipY = true;
      this.textures.set(key, t);
    }
    return t;
  }

  picture(path: string): THREE.Texture {
    let t = this.textures.get(path);
    if (!t) {
      t = this.fetch(path);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.textures.set(path, t);
    }
    return t;
  }
}
