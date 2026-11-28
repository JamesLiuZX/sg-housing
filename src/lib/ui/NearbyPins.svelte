<script lang="ts">
  import { onMount } from 'svelte';
  import { Vector3 } from 'three';
  import { distanceWords, type Place } from '../data';
  import type { Viewer } from '../engine/Viewer';
  import { nearby } from './nearby.svelte';
  import type { Session } from './session.svelte';

  /**
   * What is round the block, standing on the map where it is: a dot on the
   * ground and its name over it, for the handful placesNear picks (the
   * nearest station, the nearest primary school, the HDB car park that names
   * the block or the nearest, a station still to be built within 1 km, and
   * whatever else is within about 600 m). A planned station's dot is drawn
   * hollow and dashed, as proposed work is on a drawing, and says so in words. The stage frames the block close, so the nearest station and
   * school are often off the view: then they are named beside the Nearby
   * button instead, each with an arrow that turns with the view toward where
   * it lies. Nothing is placed over the header, the scale, the dock or the
   * switches ([data-avoid]) or over another pin, and nothing off the view is
   * drawn over the block. Placed on every rendered frame by writing
   * transforms straight to the DOM.
   *
   * The Nearby sheet is the list a screen reader reads; these are for the eye.
   */
  let {
    viewer,
    session,
    frames,
    top,
    bottom,
    left
  }: {
    viewer: Viewer;
    session: Session;
    frames: Set<() => void>;
    /** The insets the block is framed in: the band at the top, the controls at the bottom, the words on the left. */
    top: number;
    bottom: number;
    left: number;
  } = $props();

  const around = $derived(nearby.around);
  const pins = $derived(nearby.pins && around.status === 'ok' && around.postal === session.block?.postal ? around.near.pins : []);

  /** Gap kept round every pin, px. */
  const GAP = 6;
  /** Stem from the dot to the name, px. */
  const STEM = 14;
  /** Room kept at the right for the storey scale (56 px from the edge) and the gap round it, px. */
  const SCALE = 70;
  /** A dot's height above the ground, m: on the map, above its print. */
  const UP = 0.5;
  /** Off the view, only the first of the pins are named (the nearest station and school), one line each. */
  const OFF_MOST = 2;
  const OFF_LINE = 18;

  type Box = { x: number; y: number; w: number; h: number };
  const els: (HTMLElement | undefined)[] = [];
  let root = $state<HTMLElement>();
  const v = new Vector3();
  const out = { x: 0, y: 0, front: false };
  const centre = { x: 0, y: 0, front: false };

  const clear = (b: Box, taken: Box[], gap = GAP) =>
    taken.every((p) => b.x >= p.x + p.w + gap || p.x >= b.x + b.w + gap || b.y >= p.y + p.h + gap || p.y >= b.y + b.h + gap);

  function place(): void {
    if (!pins.length) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // The view the block is framed in, less a margin.
    const R = { x0: left + 12, y0: top + 10, x1: vw - SCALE, y1: vh - bottom - 10 };
    const stage = root?.closest('.bs') ?? document;
    // The stage's own controls. (A sheet over the stage covers the pins anyway, and goes without a frame to say so.)
    const taken: Box[] = [];
    for (const el of stage.querySelectorAll<HTMLElement>('[data-avoid]')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) taken.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
    // Off the view, a place is named beside the button that opens the list of them (the row's last button).
    const records = stage.querySelector<HTMLElement>('.records > :last-child')?.getBoundingClientRect() ?? null;
    viewer.project(viewer.sitePoint(0, 0, 0, v), centre);
    let offs = 0;

    for (let i = 0; i < pins.length; i++) {
      const el = els[i];
      if (!el) continue;
      const p = pins[i];
      const cap = el.querySelector<HTMLElement>('.cap');
      const w = cap?.offsetWidth ?? 0;
      const h = cap?.offsetHeight ?? 0;
      viewer.project(viewer.sitePoint(p.east, p.north, UP, v), out);
      let mode: 'at' | 'off' | null = null;
      let x = out.x;
      let y = out.y;

      const inView = out.front && out.x >= 10 && out.x <= vw - 10 && out.y >= R.y0 && out.y <= R.y1;
      if (inView && w > 0) {
        // The dot where the place is; its name over it, under it, or to one side, where there is room, the stem
        // always reaching the name. The dot itself may come close to a control: it is small.
        const dot = { x: x - 6, y: y - 6, w: 12, h: 12 };
        const inside = (b: Box) => b.x >= 8 && b.x + b.w <= vw - 8 && b.y >= R.y0 && b.y + b.h <= R.y1 + 8;
        if (clear(dot, taken, 0)) {
          // Over the dot, centred, then slid either way in steps as far as the name still stands over it; under it
          // the same; and last, beside it, level with it.
          const reach = 12;
          const shifts = [0];
          for (let s = 16; s < w / 2 - reach; s += 16) shifts.push(-s, s);
          shifts.push(-(w / 2 - reach), w / 2 - reach);
          type Spot = { lx: number; ly: number; at: 'above' | 'below' | 'side'; box: Box };
          const spots: Spot[] = [
            ...shifts.map((s): Spot => ({ lx: s - w / 2, ly: -STEM - h, at: 'above', box: { x: x - w / 2 + s, y: y - STEM - h, w, h: h + STEM } })),
            ...shifts.map((s): Spot => ({ lx: s - w / 2, ly: STEM, at: 'below', box: { x: x - w / 2 + s, y, w, h: h + STEM } })),
            { lx: -10 - w, ly: -h / 2, at: 'side', box: { x: x - 10 - w, y: y - h / 2, w: w + 10, h } },
            { lx: 10, ly: -h / 2, at: 'side', box: { x, y: y - h / 2, w: w + 10, h } }
          ];
          const spot = spots.find((s) => inside(s.box) && clear(s.box, taken));
          if (spot) {
            taken.push(spot.box, dot);
            mode = 'at';
            el.dataset.at = spot.at;
            el.style.setProperty('--lx', `${spot.lx.toFixed(1)}px`);
            el.style.setProperty('--ly', `${spot.ly.toFixed(1)}px`);
          }
        }
      }
      if (!mode && i < OFF_MOST && records) {
        // Beside the Nearby button, one line each, its arrow toward the place as the view shows it.
        let dx = out.x - centre.x;
        let dy = out.y - centre.y;
        // Behind the camera the projection flips; the direction on the ground still holds.
        if (!out.front) [dx, dy] = [-dx, -dy];
        const roomRight = vw - 12 - (records.right + 14);
        const beside = roomRight >= 170;
        x = beside ? records.right + 14 : records.left;
        y = (beside ? records.top + records.height / 2 - (OFF_MOST * OFF_LINE) / 2 : records.bottom + 8) + offs * OFF_LINE;
        el.style.setProperty('--turn', `${Math.atan2(dy, dx)}rad`);
        el.style.setProperty('--room', `${Math.max(120, beside ? roomRight : vw - 24 - records.left)}px`);
        mode = 'off';
        offs++;
      }
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.toggleAttribute('data-off', !mode);
      el.toggleAttribute('data-listed', mode === 'off');
    }
  }

  $effect(() => {
    void pins;
    place();
  });

  function track(i: number) {
    return (el: HTMLElement) => {
      els[i] = el;
      return () => {
        if (els[i] === el) els[i] = undefined;
      };
    };
  }

  onMount(() => {
    frames.add(place);
    window.addEventListener('resize', place);
    return () => {
      frames.delete(place);
      window.removeEventListener('resize', place);
    };
  });

  const FOOD = /market|food|hawker/i;
  const label = (p: Place) => (p.kind === 'mrt' ? `${p.name} MRT` : p.kind === 'lrt' ? `${p.name} LRT` : p.name);
  /** What a place is, where its name does not say: a hawker centre NEA names by its block and street, a car park, a station not built. */
  const kind = (p: Place) =>
    p.kind === 'food' && !FOOD.test(p.name) ? 'Hawker centre · ' : p.kind === 'carpark' ? 'HDB car park · ' : p.kind === 'planned' ? 'Planned station · ' : '';
  /** A school as people say it, for the one-line form: "Henry Park Primary". */
  const said = (p: Place) => label(p).replace(/ Primary School$/, ' Primary');
</script>

<div class="pins" aria-hidden="true" bind:this={root}>
  {#each pins as p, i (`${p.kind}:${p.name}`)}
    <div class="pin" data-kind={p.kind} data-off {@attach track(i)} style="--i:{i}">
      <span class="dot"></span>
      <span class="stem"></span>
      <span class="cap">
        <span class="name">{label(p)}</span>
        <span class="far num">{kind(p)}{distanceWords(p.distance)}</span>
      </span>
      <span class="line">
        <svg class="arrow" width="12" height="12" viewBox="0 0 12 12"><path d="M2 6h7.5M6.5 3 9.5 6l-3 3" /></svg>
        <span class="name">{said(p)}</span>
        <span class="far num">{distanceWords(p.distance)}</span>
      </span>
    </div>
  {/each}
</div>

<style>
  .pins {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .pin {
    position: absolute;
    top: 0;
    left: 0;
    width: 0;
    height: 0;
    will-change: transform;
    animation: fade-in 420ms var(--ease-out) both;
    animation-delay: calc(160ms + var(--i) * 70ms);
  }
  /* Crowded out or nowhere to stand: gone at once, back with the next frame that has room. */
  .pin[data-off] {
    visibility: hidden;
  }
  .dot {
    position: absolute;
    left: -5px;
    top: -5px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--ink);
    box-shadow:
      0 0 0 2px var(--surface),
      0 0 0 6px rgb(var(--surface-rgb) / 0.4);
  }
  /* Not built yet: hollow, its ring dashed. */
  .pin[data-kind='planned'] .dot {
    background: var(--surface);
    box-shadow: 0 0 0 4px rgb(var(--surface-rgb) / 0.4);
    border: 1.5px dashed var(--ink);
  }
  .stem {
    position: absolute;
    left: -0.5px;
    bottom: 5px;
    width: 1px;
    height: 9px;
    background: var(--ink);
    opacity: 0.7;
  }
  /* Over the dot, under it or beside it (--lx and --ly, from place()), its stem reaching it from over or under. */
  .cap {
    position: absolute;
    left: var(--lx, 0px);
    top: var(--ly, 0px);
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 168px;
    width: max-content;
    padding: 3px 8px 4px;
    border-radius: 10px;
    background: var(--glass);
    border: 0.5px solid var(--line);
    -webkit-backdrop-filter: blur(10px) saturate(1.3);
    backdrop-filter: blur(10px) saturate(1.3);
    text-align: center;
    line-height: 1.2;
  }
  .pin:global([data-at='below']) .stem {
    bottom: auto;
    top: 5px;
  }
  .pin:global([data-at='side']) .stem {
    display: none;
  }
  .name {
    font-size: 12.5px;
    font-weight: 600;
    letter-spacing: -0.005em;
    text-wrap: balance;
  }
  .far {
    font-size: 10.5px;
    color: var(--ink-2);
    white-space: nowrap;
  }

  /*
   * Off the view: one line beside the Nearby button, an arrow toward the place, the name, how far. A form of
   * its own, so the name over a dot is always measured as itself, whichever form is showing.
   */
  .line {
    position: absolute;
    left: 0;
    top: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: var(--room, 200px);
    width: max-content;
    line-height: 18px;
    white-space: nowrap;
    visibility: hidden;
    text-shadow:
      0 0 2px var(--surface),
      0 0 6px var(--surface);
  }
  .pin:global([data-listed]) .line {
    visibility: inherit;
  }
  .pin:global([data-listed]) .dot,
  .pin:global([data-listed]) .stem,
  .pin:global([data-listed]) .cap {
    visibility: hidden;
  }
  .arrow {
    flex: none;
    transform: rotate(var(--turn, 0rad));
  }
  .line .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
  }
  .line .far {
    font-size: 11px;
  }
  .arrow path {
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
