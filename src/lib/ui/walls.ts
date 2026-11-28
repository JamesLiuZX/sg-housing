import { getContext, setContext } from 'svelte';

/**
 * What the Rules lens asks of the engine to try the flat without a wall.
 * App.svelte provides it, since it holds the viewer; the Rules panel and the
 * rule sheet use it. What is down comes back through the engine's `removed`
 * hook into `session.removed`, so the model and the words never disagree.
 */
export interface WallActions {
  /** Takes the wall down in the model. */
  remove(id: string): void;
  /** Stands it back up. */
  restore(id: string): void;
  /** Stands every wall that is down back up. */
  restoreAll(): void;
}

const KEY = Symbol('blk-walls');

/** Call while App.svelte initialises. */
export function provideWalls(actions: WallActions): void {
  setContext(KEY, actions);
}

/** Call while a component initialises; null outside the app (a harness with no viewer). */
export function useWalls(): WallActions | null {
  return getContext<WallActions | undefined>(KEY) ?? null;
}
