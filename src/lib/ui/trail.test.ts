import { describe, expect, it } from 'vitest';
import { Trail } from './trail';

describe('Trail', () => {
  it('pushes one entry per step in from the poster, and steps back over each on the way out', () => {
    const t = new Trail(null, true);
    // Poster to block, block to flat, flat to walk.
    expect(t.settle(1)).toEqual({ push: { blk: 1, i: 1 } });
    expect(t.settle(2)).toEqual({ push: { blk: 2, i: 2 } });
    expect(t.settle(2)).toBeNull();
    expect(t.settle(3)).toEqual({ push: { blk: 3, i: 3 } });
    // The app's own way back: out of the walk, back to the block, back to the search.
    expect(t.settle(2)).toEqual({ go: -1 });
    expect(t.pop({ blk: 2, i: 2 }, 2)).toEqual({ kind: 'ours' });
    expect(t.settle(1)).toEqual({ go: -1 });
    expect(t.pop({ blk: 1, i: 1 }, 1)).toEqual({ kind: 'ours' });
    expect(t.settle(0)).toEqual({ go: -1 });
    expect(t.pop(null, 0)).toEqual({ kind: 'ours' });
    expect(t.place).toBe(0);
  });

  it("follows the phone's Back one step at a time, waiting while the camera travels", () => {
    const t = new Trail(null, true);
    t.settle(1);
    t.settle(2);
    // Back on the flat: the app goes back to the block.
    expect(t.pop({ blk: 1, i: 1 }, 2)).toEqual({ kind: 'back' });
    // On the way out nothing is pushed, even if the view reports itself still deep.
    expect(t.settle(2)).toBeNull();
    expect(t.settle(1)).toBeNull();
    // Back on the block: the poster, the page's first entry (no stamp).
    expect(t.pop(null, 1)).toEqual({ kind: 'back' });
    expect(t.settle(0)).toBeNull();
    // In again pushes again.
    expect(t.settle(1)).toEqual({ push: { blk: 1, i: 1 } });
  });

  it('puts the entry back when Back only closed a sheet', () => {
    const t = new Trail(null, true);
    t.settle(1);
    t.settle(2);
    expect(t.pop({ blk: 1, i: 1 }, 2)).toEqual({ kind: 'back' });
    expect(t.restore(2)).toEqual({ blk: 2, i: 2 });
    // The next Back goes to the block.
    expect(t.pop({ blk: 1, i: 1 }, 2)).toEqual({ kind: 'back' });
  });

  it('takes a link as the page opened, so Back from it leaves', () => {
    const t = new Trail(null, false);
    // The link lands on the flat.
    expect(t.settle(2)).toBeNull();
    // Back to the block by the app's own button: nothing of the page's below, so the entry takes the block.
    expect(t.settle(1)).toBeNull();
    // Into the flat again: a new entry above the link's own.
    expect(t.settle(2)).toEqual({ push: { blk: 2, i: 1 } });
    expect(t.settle(1)).toEqual({ go: -1 });
  });

  it('does not follow Forward', () => {
    const t = new Trail(null, true);
    t.settle(1);
    t.settle(2);
    expect(t.pop({ blk: 1, i: 1 }, 2)).toEqual({ kind: 'back' });
    t.settle(1);
    expect(t.pop({ blk: 2, i: 2 }, 1)).toEqual({ kind: 'bounce', go: -1 });
    expect(t.pop({ blk: 1, i: 1 }, 1)).toEqual({ kind: 'ours' });
  });

  it('picks up its place after a reload from the stamp history keeps', () => {
    const t = new Trail({ blk: 2, i: 2 }, false);
    expect(t.place).toBe(2);
    expect(t.settle(2)).toBeNull();
    expect(t.pop({ blk: 1, i: 1 }, 2)).toEqual({ kind: 'back' });
  });

  it('ignores a state that is not its own', () => {
    const t = new Trail({ blk: 'x', i: -3 }, true);
    expect(t.place).toBe(0);
    expect(t.settle(1)).toEqual({ push: { blk: 1, i: 1 } });
  });
});
