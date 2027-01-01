import { describe, expect, it } from 'vitest';
import { EASE, NO_CARD, Pace } from '../../src/world/pace';

const feed = (p: Pace, ms: number, n: number) => { for (let i = 0; i < n; i++) p.note(ms); };

describe('how hard to draw', () => {
  it('a machine that keeps up gets everything, also at 30 frames a second', () => {
    const p = new Pace();
    feed(p, 16.7, 2000); expect(p.level).toBe(0);
    feed(p, 33.4, 2000); expect(p.level).toBe(0);
  });
  it('a few long frames while pictures load, or a sleep, change nothing', () => {
    const p = new Pace();
    for (let i = 0; i < 400; i++) p.note(i % 4 === 0 ? 700 : 17);
    feed(p, 60_000, 100);
    expect(p.level).toBe(0);
  });
  it('a machine with no graphics card eases off within a few seconds, and no further than the last step', () => {
    const p = new Pace();
    feed(p, 139, 24); expect(p.level).toBe(2);
    feed(p, 139, 500); expect(p.level).toBe(EASE.length - 1);
  });
  it('a machine on its knees goes straight to the last step', () => {
    const p = new Pace();
    feed(p, 600, 6); expect(p.level).toBe(EASE.length - 1);
  });
  it('knows a computer with no graphics card by the name of its drawing', () => {
    for (const n of ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'llvmpipe (LLVM 17.0.6, 256 bits)', 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)']) expect(NO_CARD.test(n)).toBe(true);
    for (const n of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0)', 'Apple GPU', 'Adreno (TM) 740', 'Mali-G78', 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)']) expect(NO_CARD.test(n)).toBe(false);
  });
  it('comes back when there is room, but does not keep trying what failed', () => {
    const p = new Pace();
    feed(p, 60, 24); expect(p.level).toBe(1);
    feed(p, 17, 24 * 25); expect(p.level).toBe(0);
    feed(p, 60, 24); expect(p.level).toBe(1);
    feed(p, 17, 24 * 100); expect(p.level).toBe(1);
  });
});
