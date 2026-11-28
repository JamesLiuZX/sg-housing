import { describe, expect, it } from 'vitest';
import { H_FOV_TALL, H_FOV_WIDE, HORIZON, lensSpan, walkLens } from './walkLens';

describe('walkLens', () => {
  it('sees 60° across on a phone held upright and 80° on a wide screen', () => {
    expect(lensSpan(walkLens(390, 844), 390, 844).side * 2).toBeCloseTo(H_FOV_TALL, 0);
    expect(lensSpan(walkLens(1760, 1100), 1760, 1100).side * 2).toBeCloseTo(H_FOV_WIDE, 0);
  });

  it('puts the horizon of a level view a little above the middle', () => {
    const lens = walkLens(390, 844);
    expect(0.5 - lens.lift).toBeCloseTo(HORIZON, 10);
    const span = lensSpan(lens, 390, 844);
    // More floor than ceiling.
    expect(span.down).toBeGreaterThan(span.up);
  });

  it('never looks steeper than 58° at the top or bottom edge, narrowing on a very tall screen', () => {
    for (const [w, h] of [
      [390, 844],
      [360, 900],
      [320, 1000],
      [1100, 700]
    ]) {
      const span = lensSpan(walkLens(w, h), w, h);
      expect(span.down).toBeLessThanOrEqual(58.0001);
      expect(span.up).toBeLessThan(span.down);
    }
  });

  it('widens steadily from tall to wide', () => {
    let last = 0;
    for (const w of [380, 500, 700, 900, 1100, 1300, 1500]) {
      const side = lensSpan(walkLens(w, 800), w, 800).side;
      expect(side).toBeGreaterThanOrEqual(last - 1e-9);
      last = side;
    }
  });
});
