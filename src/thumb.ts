// Dev only: stands one bed or prop on nothing, for its picture on the shelf. See tools/thumbs.mjs.
import * as THREE from 'three';
import { dayFromParts } from './domain/dates';
import { bedFromPreset, BED_PRESETS, PROP_PRESETS, propFromPreset } from './garden/catalog';
import { emptyGarden } from './garden/home';
import { siteOf } from './garden/site';
import { FT } from './world/paint';
import { World } from './world/world';

const w = new World(document.getElementById('c') as HTMLCanvasElement, true);
w.calm = true;
w.resize(480, 360);
w.ground.mesh.visible = false;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ color: '#17332d', opacity: 0.34 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
w.scene.add(floor);
const SIZE: Record<string, number> = { 'wood-bed': 1 };
const show = (id: string) => {
  const g = emptyGarden(2027);
  let b;
  const bed = BED_PRESETS.find((p) => p.id === id);
  if (bed) { b = bedFromPreset(bed, SIZE[id] ?? 0, { x: 0, y: 0 }, 'b', ''); g.beds.push({ ...b, rot: 0 }); } else { b = propFromPreset(PROP_PRESETS.find((p) => `prop-${p.what}` === id)!, { x: 0, y: 0 }, 'o'); g.props.push(b); }
  w.hour = 9.6;
  w.set(siteOf(g), dayFromParts(2027, 6, 20));
  const v = w.view.want;
  v.yaw = b.w > b.l * 2.5 ? 0.3 : 0.55;
  v.pitch = 0.5;
  v.x = 0; v.z = 0;
  const r = Math.hypot(b.w, b.l, b.h * 1.15) * FT * 0.5;
  v.dist = r * (bed ? 5 : 6.4);
  w.scene.traverse((o) => {
    if (o.name === 'sign') o.visible = false;
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m?.blending === THREE.CustomBlending) { m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.ZeroFactor; }
  });
  w.view.now = { ...v };
  w.view.apply();
  w.view.camera.position.y += b.h * FT * 0.42;
  w.view.camera.updateMatrixWorld();
  w.poke(20);
};
Object.assign(window, { show, ids: [...BED_PRESETS.map((p) => p.id), ...PROP_PRESETS.map((p) => `prop-${p.what}`)] });
