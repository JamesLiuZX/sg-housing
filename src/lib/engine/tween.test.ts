import { describe, expect, it } from 'vitest';
import { Tweens, ease } from './tween';

describe('tweens', () => {
  it('ease a job from 0 to 1 over its time, and resolve when it ends', async () => {
    const t = new Tweens();
    const seen: number[] = [];
    let done = false;
    void t.run('camera', 1, (k) => seen.push(k), { ease: ease.linear }).then(() => (done = true));
    t.update(0.25);
    t.update(0.25);
    expect(seen).toEqual([0.25, 0.5]);
    expect(t.has('camera')).toBe(true);
    t.update(0.6);
    await Promise.resolve();
    expect(seen[seen.length - 1]).toBe(1);
    expect(done).toBe(true);
    expect(t.active).toBe(false);
  });

  it('go straight to the end when asked to run now, as with reduced motion: nothing left to animate', async () => {
    const t = new Tweens();
    const seen: number[] = [];
    // A job already running under the same tag is let go, as a new job always replaces it.
    let first = false;
    void t.run('pad', 0.5, () => undefined).then(() => (first = true));
    const ended = t.run('pad', 0.5, (k) => seen.push(k), { now: true });
    expect(seen).toEqual([1]);
    expect(t.has('pad')).toBe(false);
    expect(t.active).toBe(false);
    await ended;
    expect(first).toBe(true);
    t.update(1);
    expect(seen).toEqual([1]);
  });
});
