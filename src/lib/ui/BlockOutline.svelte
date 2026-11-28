<script lang="ts">
  import { flatPoint, groundBox, nearestSide, onFootprint, sameSide, shapePath, sideMarks } from './outline';
  import { facingWords } from './place';
  import type { Session } from './session.svelte';

  /**
   * The block from above, north up, as HDB surveyed it, with its neighbours
   * faint around it. A tap anywhere on it names the side nearest the finger,
   * and where along that side the flat is, so even a short side has the
   * whole drawing for a target; keys reach each side in turn. The chosen side
   * is drawn in sun orange with the view out of it, so the bearing the sun is
   * worked from is never in doubt.
   */
  let { session }: { session: Session } = $props();

  const block = $derived(session.block);
  const box = $derived(groundBox(block?.footprint ?? null));
  const own = $derived(block ? shapePath(block.footprint.parts) : '');
  const near = $derived(block ? block.neighbours.map((n) => shapePath(n.footprint.parts)).join('') : '');

  const sides = $derived(session.sides.map((f) => ({ f, ...sideMarks(f, box), words: facingWords(f.bearing) })));
  const chosen = $derived(session.facade);
  /** The sides in the order the compass goes round, for the arrow keys. */
  const order = $derived(sides.map((_, i) => i).sort((x, y) => sides[x].f.bearing - sides[y].f.bearing));
  /** The one side a Tab reaches: the chosen side, or the first by bearing; arrows move from it round the compass. */
  const stop = $derived.by(() => {
    const at = sides.findIndex((s) => sameSide(chosen, s.f));
    return at >= 0 ? at : (order[0] ?? 0);
  });
  const flat = $derived(chosen ? flatPoint(chosen, session.along) : null);

  let svg = $state<SVGSVGElement>();
  /** The side a mouse over the drawing would choose, so a click is never a surprise. */
  let hover = $state(-1);

  /** The side under a pointer, through the drawing's own coordinates. */
  function sideAt(e: PointerEvent): { index: number; along: number } | null {
    const m = svg?.getScreenCTM();
    if (!m || !block) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return nearestSide(session.sides, p.x, p.y, onFootprint(block.footprint.parts, p.x, p.y));
  }

  function pick(e: PointerEvent): void {
    if (e.button !== 0) return;
    const hit = sideAt(e);
    if (hit) session.chooseSide(session.sides[hit.index], hit.along);
  }

  function point(e: PointerEvent): void {
    hover = e.pointerType === 'mouse' ? (sideAt(e)?.index ?? -1) : -1;
  }

  /**
   * The sides are one group of choices, as radio buttons are: Tab reaches the group once, the arrows go round the
   * compass to the next side and choose it, Home and End go to the first and last by bearing, and Enter or Space
   * choose the side that has focus.
   */
  function key(e: KeyboardEvent, i: number): void {
    const at = order.indexOf(i);
    const step: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    let to = -1;
    if (e.key in step) to = order[(at + step[e.key] + order.length) % order.length];
    else if (e.key === 'Home') to = order[0];
    else if (e.key === 'End') to = order[order.length - 1];
    else if (e.key === 'Enter' || e.key === ' ') to = i;
    else return;
    e.preventDefault();
    session.chooseSide(sides[to].f);
    if (to !== i) svg?.querySelectorAll<SVGGElement>('.side')[to]?.focus();
  }
</script>

{#if block}
  <figure class="outline glass" aria-label="Blk {block.blk} from above, north up">
    <!-- The pointer reaches the sides through the whole drawing; each side is also its own button for keys and screen readers. -->
    <svg
      bind:this={svg}
      viewBox="{box.x} {box.y} {box.w} {box.h}"
      role="radiogroup"
      tabindex="-1"
      aria-label="The side the living room faces"
      onpointerup={pick}
      onpointermove={point}
      onpointerleave={() => (hover = -1)}
    >
      <path class="near" d={near} />
      <path class="own" d={own} />
      {#each sides as s, i (i)}
        {@const on = sameSide(chosen, s.f)}
        <g
          class="side"
          class:on
          class:hover={hover === i}
          role="radio"
          tabindex={i === stop ? 0 : -1}
          aria-checked={on}
          aria-label="{s.words.point}, {s.words.deg} degrees, a side {Math.round(s.f.length)} metres long"
          onkeydown={(e) => key(e, i)}
        >
          <!-- Focus from the keys: a ring at the side's middle, seen on the chosen side as well. -->
          <circle class="ring" cx={s.at.x} cy={s.at.y} r={box.w * 0.075} />
          <path class="edge" d={s.line} />
          {#if on}
            <path class="ray" d={s.ray} />
            <path
              class="head"
              d="M0 -3.2L-1.6 0H1.6Z"
              transform="translate({s.head.x.toFixed(1)} {s.head.y.toFixed(1)}) rotate({s.head.angle}) scale({(box.w / 60).toFixed(2)})"
            />
          {/if}
        </g>
      {/each}
      {#if flat}
        <circle class="flat" cx={flat.x} cy={flat.y} r={box.w * 0.022} />
      {/if}
    </svg>
    <span class="n" aria-hidden="true">N</span>
  </figure>
{/if}

<style>
  .outline {
    position: relative;
    margin: 0;
    width: 112px;
    padding: 6px;
    border-radius: 18px;
    pointer-events: auto;
  }
  svg {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 1;
    overflow: visible;
    cursor: pointer;
    touch-action: manipulation;
    outline: none;
  }
  .near {
    fill: rgb(var(--ink-rgb) / 0.07);
    stroke: none;
  }
  .own {
    fill: rgb(var(--ink-rgb) / 0.16);
    stroke: var(--ink);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
    stroke-linejoin: round;
  }
  .side {
    outline: none;
    /* The drawing as a whole takes the pointer; see sideAt. */
    pointer-events: none;
  }
  .edge {
    fill: none;
    stroke: var(--ink-3);
    stroke-width: 2px;
    vector-effect: non-scaling-stroke;
    stroke-linecap: round;
    stroke-dasharray: 2 3;
    transition: stroke 160ms;
  }
  .side.hover .edge {
    stroke: var(--ink);
    stroke-dasharray: none;
  }
  .side:focus-visible .edge {
    stroke: var(--ink);
    stroke-width: 3px;
    stroke-dasharray: none;
  }
  .ring {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2px;
    vector-effect: non-scaling-stroke;
    opacity: 0;
  }
  .side:focus-visible .ring {
    opacity: 1;
  }
  .side.on .edge {
    stroke: var(--sun);
    stroke-width: 3.5px;
    stroke-dasharray: none;
  }
  .ray {
    fill: none;
    stroke: var(--sun);
    stroke-width: 1.5px;
    vector-effect: non-scaling-stroke;
    stroke-dasharray: 1.5 2;
  }
  .head {
    fill: var(--sun);
  }
  .flat {
    fill: var(--surface);
    stroke: var(--sun);
    stroke-width: 2px;
    vector-effect: non-scaling-stroke;
  }
  .n {
    position: absolute;
    top: 6px;
    right: 9px;
    font: 700 11px/1 var(--font-mark);
    color: var(--sun-ink);
    pointer-events: none;
  }
  @media (min-width: 820px) {
    .outline {
      width: 168px;
      padding: 8px;
    }
  }
</style>
