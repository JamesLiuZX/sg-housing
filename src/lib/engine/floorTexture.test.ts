import { describe, expect, it } from 'vitest';
import { hero4room } from '../plan/hero4room';
import { templates } from '../plan/templates';
import { LOOKS, PLANK_L, PLANK_RUN, PLANK_STAGGER, PLANK_W, SMALL_TILE, TILE, floorLook, floorUv, planksAlongY } from './floorTexture';

describe('floorLook', () => {
  it('draws each finish as HDB flats have it', () => {
    expect(floorLook('porcelain')).toBe('porcelain');
    expect(floorLook('vinyl')).toBe('planks');
    expect(floorLook('cement')).toBe('screed');
    expect(floorLook('tile', { id: 'bath', name: 'Bath' })).toBe('ceramic');
    expect(floorLook('tile', { id: 'yard', name: 'Service yard' })).toBe('ceramic');
  });

  it('gives a kitchen 600 mm tile, whatever its id', () => {
    expect(floorLook('tile', { id: 'kitchen', name: 'Kitchen' })).toBe('kitchen');
    expect(floorLook('tile', { id: 'k1', name: 'Open kitchen' })).toBe('kitchen');
  });

  it('covers every room of every template with a look', () => {
    for (const t of templates) for (const r of t.plan.rooms) expect(LOOKS[floorLook(r.finish, r)]).toBeDefined();
  });
});

describe('looks', () => {
  it('repeat a whole number of tiles or boards', () => {
    expect(LOOKS.porcelain.period[0] % TILE).toBe(0);
    expect(LOOKS.porcelain.period[1] % TILE).toBe(0);
    expect(LOOKS.ceramic.period[0] % SMALL_TILE).toBe(0);
    expect(LOOKS.planks.period[0]).toBe(PLANK_L * PLANK_RUN);
    expect(LOOKS.planks.period[1]).toBe(PLANK_W * PLANK_STAGGER.length);
  });

  it('paint square pixels', () => {
    for (const spec of Object.values(LOOKS)) {
      const sx = spec.px[0] / spec.period[0];
      const sy = spec.px[1] / spec.period[1];
      expect(Math.abs(sx - sy) / sx).toBeLessThan(0.01);
    }
  });

  it('mirror the room from polished tile most, vinyl a little, matt tile and screed not at all', () => {
    expect(LOOKS.porcelain.gloss).toBeGreaterThan(LOOKS.kitchen.gloss);
    expect(LOOKS.kitchen.gloss).toBeGreaterThan(LOOKS.planks.gloss);
    expect(LOOKS.planks.gloss).toBeGreaterThan(0);
    expect(LOOKS.ceramic.gloss).toBe(0);
    expect(LOOKS.screed.gloss).toBe(0);
  });
});

describe('plank stagger', () => {
  it('keeps end joints of neighbouring rows at least 150 mm apart, across the repeat too', () => {
    const n = PLANK_STAGGER.length;
    for (let i = 0; i < n; i++) {
      const a = PLANK_STAGGER[i] * PLANK_L;
      const b = PLANK_STAGGER[(i + 1) % n] * PLANK_L;
      const d = Math.abs(a - b) % PLANK_L;
      expect(Math.min(d, PLANK_L - d)).toBeGreaterThanOrEqual(150);
    }
  });
});

describe('floorUv', () => {
  it('counts repeats of the pattern from the origin, at true size', () => {
    const [u, v] = floorUv('porcelain', 2400 + 100, 1200 + 100, [100, 100]);
    expect(u).toBeCloseTo(1, 10);
    expect(v).toBeCloseTo(0.5, 10);
  });

  it('turns boards to run down the plan', () => {
    const [u, v] = floorUv('planks', 1440, 2440, [0, 0], true);
    expect(u).toBeCloseTo(1, 10);
    expect(v).toBeCloseTo(1, 10);
  });

  it('lays boards along the longer side of a room', () => {
    expect(planksAlongY([[0, 0], [3000, 0], [3000, 4000], [0, 4000]])).toBe(true);
    expect(planksAlongY([[0, 0], [4000, 0], [4000, 3000], [0, 3000]])).toBe(false);
    const mbr = hero4room.rooms.find((r) => r.id === 'mbr')!;
    expect(planksAlongY(mbr.poly)).toBe(true);
  });
});
