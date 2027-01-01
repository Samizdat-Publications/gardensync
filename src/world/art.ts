// Loads the paintings. Surfaces load once; plant atlases load when a plant first appears.
import * as THREE from 'three';
import spriteJson from './sprites.json';

export interface Frame { u: [number, number]; v: [number, number]; ar: number; px: number; stem: number; foot: number }
export interface Sheet { size: [number, number]; frames: Frame[] }
export const SPRITES = spriteJson as unknown as Record<string, Sheet>;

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
  private loader = new THREE.TextureLoader();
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

  /** One plant's growth pictures. */
  sheet(id: string): THREE.Texture {
    const key = `plant:${id}`;
    let t = this.textures.get(key);
    if (!t) {
      t = this.loader.load(`${BASE}plants/${id}.webp`, () => this.onLoad());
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
      t = this.loader.load(BASE + path, () => this.onLoad());
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.textures.set(path, t);
    }
    return t;
  }
}
