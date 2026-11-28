import type { Viewer } from '../engine/Viewer';
import { pointInPoly } from '../plan/geometry';
import { faceOf, writeParams, type LinkParams } from '../ui/params';
import type { Session } from '../ui/session.svelte';
import { Trail } from '../ui/trail';

/**
 * The link is the flat. ui/params.ts holds the scheme and reads a link back;
 * this file turns what is on screen into that link, and keeps the address bar
 * in step with it as the person uses the app.
 *
 * Quietly: the address is replaced, so a sun drag is not a history entry;
 * only a step in (to a block, its flat, a walk) is pushed, so the phone's Back
 * steps back out the way the person came (ui/trail.ts). It is written a moment after
 * things stop changing, because browsers limit how often a page may replace
 * its address (Safari refuses more than 100 times in 30 seconds).
 */

/** How long the view must hold still before the address bar is brought up to date, ms. */
const SETTLE_MS = 450;

/**
 * What a link says for the view on screen, or null while the camera travels
 * between two stages (the opening, the push in and out), which no link names.
 *
 * The poster is the bare address. The block stage names the block, the
 * storey, the side and the flat, and lands there. The flat adds the lens,
 * which makes a link land on the finished model, skipping the opening; and
 * walking adds the room (`walk=1` until the walker is in one).
 */
export function linkParams(session: Session, room: string | null = null): LinkParams | null {
  const stage = session.stage;
  if (stage === 'landing') return {};
  if (stage !== 'block' && stage !== 'explore' && stage !== 'walk') return null;
  const inFlat = stage !== 'block';
  const p: LinkParams = { minutes: session.minutes, month: session.month, bare: !session.furnished };

  const place = session.place;
  if (place && place.hit.postal) {
    p.postal = place.hit.postal;
    p.storey = session.storey;
    const side = session.facade;
    if (side) {
      p.side = side.bearing;
      p.along = session.along;
      p.face = faceOf(session.sides, side);
    }
    if (session.option) p.type = session.option.flatType;
    // The layout it was seen with, so a link opened after the library changes still shows the flat that was sent.
    p.layout = session.candidate?.template.id ?? null;
    p.mirror = session.mirrored;
  } else {
    // The typical flat turns; its bearing is part of the view.
    p.facing = session.bearing;
  }

  if (inFlat) {
    p.lens = session.lens;
    if (session.lens === 'rules' && session.wall) p.wall = session.wall.id;
    // Walls taken down in the Rules lens stay down in every lens and on a walk, and so in the link.
    p.removed = [...session.removed];
    if (stage === 'walk') p.walk = room ?? '1';
  }
  return p;
}

/**
 * How deep the view on screen is, for the browser's history (ui/trail.ts):
 * the poster 0, a block or the typical flat 1, a flat in a block 2, walking
 * in it one more. Null while the camera travels between two stages.
 */
export function depthOf(session: Session): number | null {
  const stage = session.stage;
  if (stage === 'landing') return 0;
  if (stage === 'block') return 1;
  if (stage === 'explore') return session.place ? 2 : 1;
  if (stage === 'walk') return session.place ? 3 : 2;
  return null;
}

/** The query for the view on screen, without the "?"; null between stages. */
export function linkQuery(session: Session, room: string | null = null): string | null {
  const p = linkParams(session, room);
  return p ? writeParams(p) : null;
}

/**
 * The address to send: this page with the view's query. Anything in the hash
 * (Telegram puts its launch data there) is left behind.
 */
export function linkUrl(query: string, base: string = location.href): string {
  const u = new URL(base);
  u.search = query ? `?${query}` : '';
  u.hash = '';
  return u.toString();
}

/** The address to send for the view on screen; between stages, the address bar's. */
export function shareUrl(session: Session, room: string | null = null): string {
  return linkUrl(linkQuery(session, room) ?? location.search.replace(/^\?/, ''));
}

/**
 * Keeps the address bar on the view on screen, for as long as the component
 * that calls it lives (App.svelte). Walking, the room comes from the camera,
 * the way the walk's own map finds it.
 *
 * A step in (to a block, its flat, a walk) is its own history entry, so the
 * phone's Back calls `back`, the app's own way back one step (App.svelte
 * stepBack), which returns true when it changes the stage and false when it
 * only closed a sheet.
 */
export function followAddress(session: Session, viewer: () => Viewer | null, frames: Set<() => void>, back: () => boolean = () => false): void {
  let room = $state<string | null>(null);

  $effect(() => {
    if (session.stage !== 'walk') {
      room = null;
      return;
    }
    const plan = session.plan;
    const follow = () => {
      const v = viewer();
      if (!v || v.mode !== 'walk') return;
      const at = v.walkPose();
      // Between rooms (a doorway, the corridor) the last room stands.
      const here = plan.rooms.find((r) => pointInPoly(at.x, at.y, r.poly))?.id;
      if (here && here !== room) room = here;
    };
    frames.add(follow);
    follow();
    return () => frames.delete(follow);
  });

  /** The query the address bar holds. */
  let shown = location.search.replace(/^\?/, '');
  let wanted = shown;
  /** Set once the view has left the page the person opened; until then the poster leaves their address alone. */
  let moved = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The history entries of the steps in, so Back steps out (ui/trail.ts). */
  const trail = new Trail(history.state, shown === '');

  const write = () => {
    clearTimeout(timer);
    timer = undefined;
    if (wanted === shown) return;
    try {
      history.replaceState(history.state, '', linkUrl(wanted) + location.hash);
      shown = wanted;
    } catch {
      // Refused (too many in a row, or a sandboxed frame): the next change tries again.
    }
  };

  $effect(() => {
    const p = linkParams(session, room);
    if (!p) return;
    // On the poster at first, a link is still being looked up or has failed: its address stays, to try again from.
    if (session.stage === 'landing' && !moved) return;
    moved = true;
    wanted = writeParams(p);
    const step = trail.settle(depthOf(session) ?? 0);
    if (step) {
      clearTimeout(timer);
      timer = undefined;
      try {
        if ('push' in step) {
          history.pushState(step.push, '', linkUrl(wanted) + location.hash);
          shown = wanted;
        } else {
          // Back over the entry this step out leaves; its popstate brings the address up to date.
          history.go(step.go);
        }
      } catch {
        // A sandboxed frame: the address stays as it is.
      }
      return;
    }
    if (wanted === shown) {
      clearTimeout(timer);
      timer = undefined;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(write, SETTLE_MS);
  });

  // The phone's Back: one step back in the app (a sheet, the walk, the flat, the block), as Telegram's back button does.
  $effect(() => {
    const onpop = (e: PopStateEvent) => {
      shown = location.search.replace(/^\?/, '');
      const popped = trail.pop(e.state, depthOf(session));
      if (popped.kind === 'bounce') {
        history.go(popped.go);
        return;
      }
      if (popped.kind === 'back' && !back()) {
        // Only a sheet closed: the entry the browser left is put back, so the next Back steps out of the flat.
        const now = depthOf(session);
        if (now === null) return;
        try {
          history.pushState(trail.restore(now), '', linkUrl(wanted) + location.hash);
          shown = wanted;
        } catch {
          // Refused: the next Back leaves the flat.
        }
        return;
      }
      // The entry's address is brought to the view on screen; after a step out, once the view has settled.
      if (popped.kind !== 'back') write();
    };
    window.addEventListener('popstate', onpop);
    return () => window.removeEventListener('popstate', onpop);
  });

  // A page put away (another app, the browser's own share) takes the latest view with it.
  $effect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') write();
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', write);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', write);
      clearTimeout(timer);
    };
  });
}
