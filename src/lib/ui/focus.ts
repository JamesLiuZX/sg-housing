/**
 * Focus follows the stage (App.svelte). When the control that had focus went
 * with the stage it was on, focus goes to the new stage's starting point,
 * marked `data-focus`: its heading, or walking, the way back out. So a
 * keyboard and a screen reader start from the top of what is there.
 *
 * A control still fading out counts as gone: Svelte makes a leaving node
 * inert, and the browser drops focus from it a frame later, so waiting for it
 * would leave focus on nothing (the way out of a walk fades as the flat
 * comes back).
 *
 * Before any key or tap, as when a link opens straight into the walk, only a
 * heading is given focus, never a control: a browser rings a control focused
 * that early as if a key had moved focus there, which entering by a tap never
 * shows. The first Tab then takes focus to the way out (firstTab), where it
 * would have been, and from the first key or tap on, focus follows every
 * stage as before.
 */

/** A node on the page, as much as the step reads of it. */
interface PageNode {
  isConnected: boolean;
  closest(selector: string): unknown;
}

/** As much of the page as the step needs: a test can stand in for it. */
export interface FocusPage {
  activeElement: PageNode | null;
  body: unknown;
  querySelectorAll(selector: string): Iterable<PageNode & { tabIndex: number; focus(options?: FocusOptions): void }>;
}

/** Where a stage marks its starting point. */
export const START = '.layer [data-focus]';

/** Off the page, or on its way off it. */
function leaving(n: PageNode): boolean {
  return !n.isConnected || !!n.closest('[inert]');
}

/**
 * Moves focus to the stage's starting point if nothing on the page holds it;
 * `pressed` once a key or a tap has been used since the page opened. True
 * when focus was moved.
 */
export function followStage(page: FocusPage, pressed: boolean): boolean {
  const a = page.activeElement;
  if (a && a !== page.body && !leaving(a)) return false;
  // The stage that is leaving may still be on the page, its own starting point with it.
  const start = [...page.querySelectorAll(START)].find((s) => !leaving(s));
  // A heading (tabindex -1) shows no ring; a control does, if focused before anything was pressed.
  if (!start || (!pressed && start.tabIndex >= 0)) return false;
  start.focus({ preventScroll: true });
  return true;
}

/**
 * The first Tab of a visit, before any other key or tap, with nothing holding
 * focus: it goes to the stage's starting point, as focus following the stage
 * would have put it, rather than to wherever the browser's starting point has
 * drifted to (scrolling the room strip moves it). True when it took the Tab,
 * and the caller then keeps the browser from moving focus on again.
 */
export function firstTab(page: FocusPage, key: { key: string; shiftKey: boolean }, pressed: boolean): boolean {
  if (pressed || key.key !== 'Tab' || key.shiftKey) return false;
  return followStage(page, true);
}
