/**
 * The browser's history, kept in step with how deep the person has gone into
 * Blk, so the phone's Back button steps back out the way they came in (the
 * walk, the flat, the block, the search) instead of leaving the app.
 *
 * Each step in (the poster to a block, a block to its flat, the flat to a
 * walk) gets its own history entry. A step out by the app's own buttons goes
 * back over that entry, so Back does not walk through it a second time.
 * Everything else (a sun drag, a lens, a storey) only replaces the address
 * of the entry on screen (share/link.svelte.ts).
 *
 * This class only keeps the books; the caller makes the history calls it
 * returns. Depths are share/link.svelte.ts's depthOf: 0 the poster, 1 a block
 * or the typical flat, 2 a flat in a block, one more walking in it.
 */

/** What an entry this page pushed carries in history.state. */
export interface Stamp {
  /** How deep its view is. */
  blk: number;
  /** Its place in the browser's history, counted from the entry the page was opened on. */
  i: number;
}

function stampOf(state: unknown): Partial<Stamp> {
  if (!state || typeof state !== 'object') return {};
  const s = state as Record<string, unknown>;
  const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined);
  return { blk: int(s.blk), i: int(s.i) };
}

/** What a popstate asks of the page. */
export type Popped =
  /** A traversal the page asked for itself: only bring the address up to date. */
  | { kind: 'ours' }
  /** The person went back: step the app back once (see App.svelte stepBack). */
  | { kind: 'back' }
  /** Forward is not followed: go this far back to where the view is. */
  | { kind: 'bounce'; go: number }
  /** The view is already as deep as the entry: only bring the address up to date. */
  | { kind: 'stay' };

export class Trail {
  /** How deep the view of each history entry this page knows is, by its place in history. */
  private depths: (number | undefined)[] = [];
  /** The place in history of the entry on screen. */
  private at: number;
  /** After Back was followed, the depth the view is travelling out to; null otherwise. */
  private toward: number | null = null;
  /** Traversals the page asked for itself whose popstate has not come yet. */
  private ours = 0;

  /**
   * `state` is history.state as the page loads (a reload keeps the stamp of
   * the entry it reloads). `bare` is true when the page was opened on the
   * bare address, whose view is the poster.
   */
  constructor(state: unknown, bare: boolean) {
    const s = stampOf(state);
    this.at = s.i ?? 0;
    if (s.blk !== undefined) this.depths[this.at] = s.blk;
    else if (bare) this.depths[this.at] = 0;
  }

  /** The place in history of the entry on screen. */
  get place(): number {
    return this.at;
  }

  /**
   * The view has settled at `depth`. A step in returns the stamp of a new
   * entry to push; a step out by the app's own way back returns how far to
   * go back over the entry it leaves. Null: only replace the address.
   */
  settle(depth: number): { push: Stamp } | { go: number } | null {
    const here = this.depths[this.at];
    // The page as it was opened (a link, a reload): Back from here goes wherever it went before Blk.
    if (here === undefined) {
      this.depths[this.at] = depth;
      return null;
    }
    if (this.toward !== null) {
      // Still on the way out after Back: the camera is travelling, nothing new to record.
      if (depth > this.toward) return null;
      this.toward = null;
    }
    if (depth > here) {
      this.at += 1;
      this.depths.length = this.at;
      this.depths[this.at] = depth;
      return { push: { blk: depth, i: this.at } };
    }
    if (depth < here) {
      if (this.at > 0 && this.depths[this.at - 1] === depth) {
        this.at -= 1;
        this.ours += 1;
        return { go: -1 };
      }
      // Nothing of this page's below (a link opened on the flat, then back to its block): the entry takes the view.
      this.depths[this.at] = depth;
    }
    return null;
  }

  /** The browser has moved to the entry whose state is `state`; `now` is the view's depth, null while the camera travels. */
  pop(state: unknown, now: number | null): Popped {
    if (this.ours > 0) {
      this.ours -= 1;
      return { kind: 'ours' };
    }
    const s = stampOf(state);
    const i = s.i ?? 0;
    if (i > this.at) {
      this.ours += 1;
      return { kind: 'bounce', go: this.at - i };
    }
    this.at = i;
    const to = s.blk ?? this.depths[i] ?? 0;
    this.depths[i] = to;
    if (now !== null && now > to) {
      this.toward = to;
      return { kind: 'back' };
    }
    return { kind: 'stay' };
  }

  /**
   * The app's way back only closed something on the same stage (a sheet):
   * the entry the browser left is put back, so the next Back steps out.
   * Returns its stamp, to push.
   */
  restore(now: number): Stamp {
    this.toward = null;
    this.at += 1;
    this.depths.length = this.at;
    this.depths[this.at] = now;
    return { blk: now, i: this.at };
  }
}
