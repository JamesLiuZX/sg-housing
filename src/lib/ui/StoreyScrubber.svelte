<script lang="ts">
  import { fade } from 'svelte/transition';
  import { ms } from './motion';
  import { monthYear, storeyRange, typeWords } from './place';
  import { dollars, monthLong, onStorey, soldBands, typeSales } from './sales';
  import type { Session } from './session.svelte';

  /**
   * The block's height as a scale you run a thumb along, the way a lift
   * panel reads: one tick a storey, every fifth longer, and a darker stroke
   * on each range of storeys where a flat of the chosen type has been resold
   * since 2017. With `tag` (a phone, where the storey has no room of its own)
   * the thumb carries the storey's number, and the last sale of that type on
   * the thumb's range of storeys rides beside it, its range drawn darker, so
   * the price of a height is read where the finger is. Without it the storey
   * and its resales are StoreyReadout's, at the foot of the scale.
   */
  let { session, tag = false }: { session: Session; tag?: boolean } = $props();

  const n = $derived(session.storeys);
  /** Storey 1 is the void deck: the scale shows it, but the thumb stops a storey above. */
  const low = $derived(session.lowest);
  const storey = $derived(session.storey);
  const flatType = $derived(session.option?.flatType ?? null);
  const sales = $derived(typeSales(session.resales, flatType));
  const sold = $derived(soldBands(sales));
  /** The latest sale of the type on the range of storeys the thumb is on. */
  const here = $derived(sales.find((s) => onStorey(s, storey)) ?? null);
  const hereBand = $derived(here ? sold.find(([a, b]) => storey >= a && storey <= b) : null);
  /** A sale's storeys in a sentence, "storeys 13 to 15": "#13" is a label, not a word to be read out. */
  const storeysWords = (s: { storeyRange: string }) => {
    const g = storeyRange(s.storeyRange);
    return g ? `storeys ${g[0]} to ${g[1]}` : s.storeyRange.toLowerCase();
  };
  // The block's height is said only when HDB's record gives it; a stand-in height is the model's, not a fact.
  const valueText = $derived(
    (session.storeysKnown ? `Storey ${storey} of ${n}` : `Storey ${storey}`) +
      (tag && here && flatType ? `; last ${typeWords(flatType)} resale on ${storeysWords(here)}, ${dollars(here.price)}, ${monthLong(here.month)}` : '')
  );

  let rail = $state<HTMLElement>();
  let h = $state(0);
  /** Clear space at each end of the rail, so the thumb never runs off it. */
  const PAD = $derived(tag ? 14 : 12);
  const y = (s: number) => (n <= 1 ? h / 2 : h - PAD - ((s - 1) / (n - 1)) * (h - 2 * PAD));

  let held = $state(false);
  let pointer: number | null = null;

  function set(next: number): void {
    const s = Math.min(n, Math.max(low, Math.round(next)));
    if (s !== storey) session.setStorey(s);
  }

  function at(clientY: number): number {
    const box = rail!.getBoundingClientRect();
    const t = (box.bottom - PAD - clientY) / Math.max(1, box.height - 2 * PAD);
    return 1 + t * (n - 1);
  }

  function down(e: PointerEvent): void {
    if (e.button !== 0 || pointer !== null) return;
    rail!.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    held = true;
    set(at(e.clientY));
  }
  function move(e: PointerEvent): void {
    if (pointer === e.pointerId) set(at(e.clientY));
  }
  function release(e: PointerEvent): void {
    if (pointer !== e.pointerId) return;
    pointer = null;
    held = false;
  }

  const STEPS: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 };
  function key(e: KeyboardEvent): void {
    const step = STEPS[e.key];
    if (step) set(storey + step);
    else if (e.key === 'Home') set(low);
    else if (e.key === 'End') set(n);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
</script>

<div class="storeys" class:tag class:held>
  {#if tag && here && h > 0}
    <!-- The price of this height, beside the finger; a tap opens every sale, with its source. A screen reader hears it in the
         slider's value, and a keyboard opens the same sheet from Sales under the block's name, so it is a pointer's shortcut only. -->
    <button
      class="price"
      type="button"
      tabindex="-1"
      aria-hidden="true"
      data-avoid
      style:transform="translateY({y(storey).toFixed(1)}px)"
      transition:fade={{ duration: ms(160) }}
      onclick={() => (session.sheet = 'sales')}
    >
      <span class="p num">{dollars(here.price)}</span>
      <span class="m num">{monthYear(here.month)}</span>
    </button>
  {/if}
  <div
    class="rail"
    class:held
    bind:this={rail}
    bind:clientHeight={h}
    role="slider"
    tabindex="0"
    aria-orientation="vertical"
    aria-label="Storey"
    aria-valuemin={low}
    aria-valuemax={n}
    aria-valuenow={storey}
    aria-valuetext={valueText}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={release}
    onpointercancel={release}
    onkeydown={key}
  >
    {#if h > 0}
      <svg width="48" height={h} viewBox="0 0 48 {h}" aria-hidden="true">
        <line class="spine" x1="30" x2="30" y1={y(1)} y2={y(n)} />
        {#each { length: n } as _, i (i)}
          {@const s = i + 1}
          <line class="tick" class:major={s % 5 === 0 || s === 1 || s === n} x1={s % 5 === 0 ? 20 : 24} x2="30" y1={y(s)} y2={y(s)} />
        {/each}
        {#each sold as [a, b] (a)}
          <line class="sold" class:here={tag && hereBand?.[0] === a} x1="35" x2="35" y1={y(Math.min(n, a))} y2={y(Math.min(n, b))} />
        {/each}
        <g class="thumb" style:transform="translateY({y(storey).toFixed(1)}px)">
          <line class="lead" x1="2" x2={tag ? 14 : 18} y1="0" y2="0" />
          {#if tag}
            <rect class="cap" x="14" y="-11" width="32" height="22" rx="11" />
            <text class="no" x="30" y="4.2" text-anchor="middle">{storey}</text>
          {:else}
            <rect class="cap" x="18" y="-7" width="24" height="14" rx="7" />
          {/if}
        </g>
      </svg>
    {/if}
  </div>
</div>

<style>
  .storeys {
    position: relative;
    display: flex;
    justify-content: flex-end;
    height: 100%;
    pointer-events: none;
  }

  .rail {
    position: relative;
    flex: none;
    width: 48px;
    height: 100%;
    touch-action: none;
    cursor: grab;
    pointer-events: auto;
    outline: none;
    border-radius: 14px;
  }
  .rail.held {
    cursor: grabbing;
  }
  .rail:focus-visible {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }
  svg {
    display: block;
    overflow: visible;
  }
  .spine {
    stroke: var(--line);
    stroke-width: 1;
  }
  .tick {
    stroke: var(--ink-3);
    stroke-width: 1;
  }
  .tick.major {
    stroke: var(--ink-2);
  }
  .sold {
    stroke: var(--ink);
    stroke-width: 2;
    stroke-linecap: round;
    opacity: 0.55;
    transition:
      opacity 200ms,
      stroke-width 200ms;
  }
  /* The range the price beside the thumb was sold on. */
  .sold.here {
    stroke-width: 3;
    opacity: 1;
  }
  .thumb {
    transition: transform 220ms var(--spring-snappy);
  }
  .held .thumb {
    transition-duration: 60ms;
  }
  .cap {
    fill: var(--ink);
    stroke: var(--surface);
    stroke-width: 1.5;
    transition: transform 260ms var(--spring);
    transform-origin: 30px 0;
  }
  .held .cap {
    transform: scale(1.12);
  }
  .no {
    font-family: var(--font-mono);
    font-size: 11.5px;
    font-weight: 500;
    letter-spacing: -0.02em;
    fill: var(--surface);
    pointer-events: none;
  }
  .lead {
    stroke: var(--ink);
    stroke-width: 1;
  }

  /* The price, left of the thumb, its middle on the thumb's line. */
  .price {
    position: absolute;
    top: 0;
    right: 46px;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    margin-top: -18px;
    padding: 3px 8px 4px;
    border-radius: 10px;
    background: var(--glass);
    border: 0.5px solid var(--line);
    -webkit-backdrop-filter: blur(12px) saturate(1.3);
    backdrop-filter: blur(12px) saturate(1.3);
    line-height: 1.2;
    text-align: right;
    white-space: nowrap;
    pointer-events: auto;
    transition: transform 220ms var(--spring-snappy);
  }
  /* 44 px to the finger, round a tag a little smaller. */
  .price::before {
    content: '';
    position: absolute;
    inset: -5px -4px;
  }
  .price:active .p {
    opacity: 0.7;
  }
  .held .price {
    transition-duration: 60ms;
    pointer-events: none;
  }
  .p {
    font-size: 13px;
    font-weight: 500;
  }
  .m {
    font-size: 10.5px;
    color: var(--ink-2);
  }
</style>
