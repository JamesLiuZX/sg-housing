<script lang="ts">
  import { untrack } from 'svelte';
  import type { Viewer } from '../engine/Viewer';
  import BlockOutline from './BlockOutline.svelte';
  import Disclosure from './Disclosure.svelte';
  import FlatChooser from './FlatChooser.svelte';
  import MapCredit from './MapCredit.svelte';
  import { nearby } from './nearby.svelte';
  import NearbyPins from './NearbyPins.svelte';
  import { facingWords, factsLine, roadName, storeyTag } from './place';
  import { askAgain, failed, troubleWords } from './records';
  import type { Session } from './session.svelte';
  import Source from './Source.svelte';
  import StoreyReadout from './StoreyReadout.svelte';
  import StoreyScrubber from './StoreyScrubber.svelte';
  import SunPill from './SunPill.svelte';

  /**
   * The block stage: the real block stands in the middle, and round it only
   * what it takes to find a flat in it. Who the block is, top left. Its
   * height, as a scale at the right edge under the thumb: on a phone the
   * thumb carries the storey's number and the last sale of the chosen type
   * there; on a wide screen the storey and its resales stand at the scale's
   * foot. The side the living room faces, tapped on the block (or on its
   * outline, top right). The flat type and the way in at the bottom, with the
   * sun, which arrives low in the west so the shadows say where it will fall.
   * Under the block's facts, what opens its records: every sale (Sales) and
   * what is round it (Nearby), which once opened also stands on the map as
   * pins. On the ground at the bottom left, the map's switch and its credit.
   *
   * Nothing worth reading is read through the block. The words sit in bands
   * at the top and bottom (on a wide screen, the left and bottom), their
   * sizes are reported, and the engine frames the block in what is left.
   * Only the scale's rail stands beside the block, at the edge.
   */
  let {
    session,
    wide,
    leaving,
    bottom = $bindable(0),
    left = $bindable(0),
    top = $bindable(0),
    viewer = null,
    frames = null,
    onenter,
    onback
  }: {
    session: Session;
    wide: boolean;
    leaving: boolean;
    /** For the pins of what is round the block: the model they stand on, and its rendered frames. */
    viewer?: Viewer | null;
    frames?: Set<() => void> | null;
    /** Height of the controls along the bottom, px. */
    bottom?: number;
    /** On a wide screen, where the words on the left end, px. */
    left?: number;
    /** On a phone, height of the band of words at the top, px. */
    top?: number;
    onenter: () => void;
    onback: () => void;
  } = $props();

  const hit = $derived(session.place?.hit);
  const facts = $derived(factsLine(session.facts));
  const source = $derived(session.facts?.source ?? null);
  /** When HDB's property record was read, for its Source line. */
  const read = $derived.by(() => {
    const f = session.place?.facts;
    return f?.status === 'ok' ? new Date(f.fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  });
  /** The property record did not load (or has no entry for the block): the height drawn is a stand-in, and the band says so. */
  const record = $derived(session.place?.facts ?? null);
  const unknown = $derived(!!record && record.status !== 'ok');
  let asking = $state(false);
  /** Asks data.gov.sg again for what did not load, keeping the storey, the side and the flat chosen. */
  async function again(): Promise<void> {
    const p = session.place;
    if (!p || asking) return;
    asking = true;
    const next = await askAgain(p);
    asking = false;
    session.refresh(next);
  }
  const faces = $derived(session.facade ? facingWords(session.facade.bearing) : null);
  const mapOn = $derived(session.ground === 'map');

  let panel = $state<HTMLElement>();
  let panelW = $state(0);
  $effect(() => {
    void panelW;
    left = wide && panel ? Math.round(panel.offsetLeft + panel.offsetWidth) : 0;
  });
  /** Height of the switches and the map's credit on the ground, so the scale stops above them. */
  let groundH = $state(0);
  // Another block forgets what was round the last one, and its pins.
  $effect(() => {
    const postal = session.block?.postal ?? null;
    untrack(() => nearby.forget(postal));
  });
</script>

{#snippet who(big: boolean)}
  <div class="who" class:big>
    <button class="back glass" onclick={onback} aria-label="Back to search">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M11 4 6 9l5 5" /></svg>
      {#if big}<span>Search</span>{/if}
    </button>
    <div class="name">
      <h1 class="blk" tabindex="-1" data-focus aria-label="Block {hit?.blk}">Blk {hit?.blk}</h1>
      <p class="road">{hit ? roadName(hit.road) : ''}</p>
      {#if facts.length}
        <!-- Separated for the eye by a dot, for a screen reader by a comma, so "completed 2017, 208 flats" is not heard as one number. -->
        <p class="facts">
          {#each facts as f, i (f)}{#if i}<span class="dot" aria-hidden="true">{' · '}</span><span class="visually-hidden">, </span>{/if}<span>{f}</span>{/each}
        </p>
        {#if source}
          <div class="src"><Source by="HDB" via="data.gov.sg" href={source.url} asOf={read ? `read ${read}` : undefined} /></div>
        {/if}
      {:else if unknown}
        <!-- No record of the block's height: the model's is a stand-in, and that is said where the height would be. -->
        <p class="facts unknown">
          {#if record?.status === 'not-found'}
            HDB's property record has no entry for this block, so its height is not known: it is drawn {session.storeys} storeys high.
          {:else}
            HDB's property record did not load ({troubleWords(record)}), so the height is not known: it is drawn {session.storeys} storeys high.
            {#if failed(record)}<button class="again" onclick={again} disabled={asking}>{asking ? 'Asking data.gov.sg' : 'Try again'}</button>{/if}
          {/if}
        </p>
      {/if}
    </div>
  </div>
{/snippet}

{#snippet records()}
  <!-- The block's records, each opening in the sheet: every resale, and what is round the block. -->
  <div class="records">
    <button class="record glass" aria-haspopup="dialog" onclick={() => (session.sheet = 'sales')}>Sales</button>
    <button class="record glass" aria-haspopup="dialog" onclick={() => (session.sheet = 'nearby')}>Nearby</button>
  </div>
{/snippet}

{#snippet cta()}
  <!-- A type Blk cannot draw has no way in, so nothing asks for a side; FlatChooser says why. -->
  {#if !session.missing}
    <div class="cta">
      {#if faces}
        <p class="faces">
          <span class="k">Faces</span> <strong>{faces.point}</strong> · <span class="num">{faces.deg}°</span>
        </p>
        <button class="btn btn-primary enter" onclick={onenter} disabled={leaving}>
          Enter {storeyTag(session.storey)}
          <svg class="nudge" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <path d="M3 9h12M10 4l5 5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      {:else}
        <p class="prompt">
          <span class="tap" aria-hidden="true"></span>
          Tap the side your living room faces.
        </p>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet ground()}
  <!-- OneMap's map under the block: the switch for it, and its attribution while it is on the table, on the ground's own corner. -->
  <div class="ground" style:bottom="{bottom + 10}px" style:left={wide ? `${left + 24}px` : null} bind:clientHeight={groundH} data-avoid>
    <button class="maponoff glass" class:on={mapOn} aria-pressed={mapOn} onclick={() => (session.ground = mapOn ? 'paper' : 'map')}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path class="sheet-of" d="M2.5 4.6 6.5 3l5 1.6 4-1.6v10.4l-4 1.6-5-1.6-4 1.6Z" />
        <path d="M6.5 3v10.4M11.5 4.6V15" />
        <path class="off" d="M2.6 15.4 15.4 2.6" />
      </svg>
      Map
    </button>
    <!-- Its line is kept while the map is away, so the switch never moves under the finger that pressed it. -->
    <div class="credit"><MapCredit shown={session.mapShown} /></div>
  </div>
{/snippet}

<div class="bs" class:wide class:leaving style:--left="{left}px">
  <!-- What is round the block, standing on the map: under every control, which it keeps clear of. -->
  {#if viewer && frames}
    <div class="around"><NearbyPins {viewer} {session} {frames} {top} bottom={bottom + 10 + groundH} left={wide ? left : 0} /></div>
  {/if}
  {#if wide}
    <section class="panel" bind:this={panel} bind:clientWidth={panelW} data-avoid>
      {@render who(true)}
      {@render records()}
      <div class="sheet">
        <FlatChooser {session} />
        {@render cta()}
      </div>
      <p class="disclose"><Disclosure {session} /></p>
    </section>
    <div class="map" data-avoid><BlockOutline {session} /></div>
    <div class="scale" style:bottom="{bottom + 12}px" data-avoid><StoreyScrubber {session} /></div>
    <div class="base" bind:clientHeight={bottom} style:left="{left + 24}px" data-avoid>
      <div class="sun"><SunPill {session} /></div>
      <StoreyReadout {session} />
    </div>
  {:else}
    <div class="band" bind:clientHeight={top}>
      <header class="top" data-avoid>
        {@render who(false)}
        <p class="disclose"><Disclosure {session} /></p>
        {@render records()}
      </header>
      <div class="map" data-avoid><BlockOutline {session} /></div>
    </div>
    <!-- The scale stops above the switches on the ground, so the price riding its thumb never lands on them. -->
    <div class="scale" style:top="{top + 8}px" style:bottom="{bottom + 10 + groundH + 6}px" data-avoid><StoreyScrubber {session} tag /></div>
    <div class="dock" style:--band="{top}px" bind:clientHeight={bottom} data-avoid>
      <SunPill {session} />
      <div class="sheet glass">
        <FlatChooser {session} />
        {@render cta()}
      </div>
    </div>
  {/if}
  <!-- After the block's name and its controls, so a keyboard meets those first; it stands on its own corner of the ground. -->
  {@render ground()}
</div>

<style>
  .bs {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .bs > * {
    pointer-events: auto;
  }
  /* Everything steps out of the way of the push-in. */
  .bs > * {
    transition:
      opacity 300ms var(--ease-in),
      transform 420ms var(--ease-in);
  }
  .leaving > * {
    opacity: 0;
    pointer-events: none;
  }
  .leaving > .band,
  .leaving > .panel {
    transform: translateY(-14px);
  }
  .leaving > .dock,
  .leaving > .base {
    transform: translateY(20px);
  }
  .leaving > .scale,
  .leaving > .map {
    transform: translateX(16px);
  }
  /* The pins take no touches: the block under them does. */
  .bs > .around {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  /* On a wide screen the scene fades into the paper under the words on the left, as it does under the band on a phone. */
  .bs.wide::before {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    width: calc(var(--left, 0px) + 120px);
    background: linear-gradient(to right, rgb(var(--surface-rgb) / 0.84), rgb(var(--surface-rgb) / 0.7) 70%, rgb(var(--surface-rgb) / 0));
    pointer-events: none;
    transition: opacity 300ms var(--ease-in);
  }
  .bs.wide.leaving::before {
    opacity: 0;
  }

  /* ── The band at the top of a phone: who the block is, and its outline ── */
  /* Its height is the top inset, so the block is framed below it. It spans the width; touches between its parts reach the block. */
  .bs > .band {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding: calc(var(--gutter) + var(--safe-t)) calc(var(--gutter) + var(--safe-r)) 0 calc(var(--gutter) + var(--safe-l));
    pointer-events: none;
  }
  /* The block is framed below the band, but its neighbours stand where they stand; the scene fades into the paper under the words. */
  .bs > .band::before {
    content: '';
    position: absolute;
    inset: 0 0 -32px;
    background: linear-gradient(to bottom, rgb(var(--surface-rgb) / 0.78), rgb(var(--surface-rgb) / 0.6) 62%, rgb(var(--surface-rgb) / 0));
  }
  .band > * {
    position: relative;
  }
  .top {
    flex: 1;
    min-width: 0;
    animation: rise-in 600ms var(--ease-out) 120ms both;
    pointer-events: none;
    text-shadow:
      0 0 2px var(--surface),
      0 0 6px var(--surface),
      0 0 14px rgb(var(--surface-rgb) / 0.85);
  }
  /* The way back and the number on one row, as in the bar inside the flat; the road and the facts under them, the width of the band. */
  .who {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr);
    align-items: center;
    column-gap: 10px;
  }
  .who:not(.big) .name {
    display: contents;
  }
  .who:not(.big) .road,
  .who:not(.big) .facts,
  .who:not(.big) .src {
    grid-column: 1 / -1;
    padding-left: 2px;
  }
  .back,
  .src,
  .again {
    pointer-events: auto;
  }
  .back {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 44px;
    height: 44px;
    border-radius: 999px;
    text-shadow: none;
    transition: transform 180ms var(--ease-out);
  }
  .back:active {
    transform: scale(0.94);
  }
  .back path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .name {
    min-width: 0;
    padding-left: 2px;
  }
  /* Set large, the way the number is painted on the end wall of the block. */
  .blk {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    /* The number shrinks on a narrow phone (320 px, or a zoomed one) before it is cut: "BLK 440A" whole at 320 px. */
    font: 700 clamp(30px, calc(28.5vw - 58px), 44px) / 0.82 var(--font-mark);
    letter-spacing: 0;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .road {
    margin-top: 6px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .who:not(.big) .road {
    margin-top: 4px;
  }
  .facts {
    margin-top: 2px;
    font-size: 12px;
    line-height: 1.35;
    color: var(--ink-2);
  }
  .dot {
    white-space: pre;
  }
  /* The facts' source, directly under them, in the words every Source line uses. */
  .src :global(.source) {
    margin-top: 1px;
    font-size: 10.5px;
  }
  .big .src :global(.source) {
    font-size: 11px;
  }
  /* No record of the height: said in the facts' place, with the way to ask again. */
  .unknown {
    max-width: 44ch;
  }
  .again {
    position: relative;
    margin-left: 2px;
    font-weight: 600;
    color: var(--ink);
    text-decoration: underline;
    text-decoration-color: var(--ink-3);
    text-underline-offset: 2px;
    text-shadow: none;
  }
  /* 44 px to the finger over the words round it. */
  .again::before {
    content: '';
    position: absolute;
    inset: -14px -8px;
  }
  .disclose {
    margin-top: 8px;
    font-size: 11px;
    color: var(--ink-2);
  }
  .top .disclose {
    margin-top: 6px;
  }

  /* The block's records: two small pills under its facts, each a 44 px target round a 34 px mark. */
  .records {
    display: flex;
    gap: 8px;
    margin-top: 10px;
  }
  .record {
    position: relative;
    display: inline-flex;
    align-items: center;
    height: 34px;
    padding: 0 14px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: -0.005em;
    text-shadow: none;
    pointer-events: auto;
    transition: transform 180ms var(--ease-out);
  }
  .record::before {
    content: '';
    position: absolute;
    inset: -5px -4px;
  }
  .record:active {
    transform: scale(0.96);
  }
  .wide .records {
    gap: 10px;
    margin-top: -10px;
  }
  .wide .record {
    height: 40px;
    padding: 0 18px;
    font-size: 14px;
  }

  /* ── The outline and the scale ── */
  .map {
    flex: none;
    animation: rise-in 600ms var(--ease-out) 200ms both;
    pointer-events: auto;
  }
  .bs > .map {
    position: absolute;
    top: calc(var(--gutter) + var(--safe-t));
    right: calc(var(--gutter) + var(--safe-r));
  }
  .scale {
    position: absolute;
    right: calc(var(--gutter) - 4px + var(--safe-r));
    animation: scale-in 640ms var(--ease-out) 260ms both;
  }
  @keyframes scale-in {
    from {
      opacity: 0;
      transform: translateX(18px);
    }
  }

  /* ── OneMap's map: its switch and its attribution, at the foot of the stage on the left, on the ground they speak for ── */
  .bs > .ground {
    position: absolute;
    left: calc(var(--gutter) + var(--safe-l));
    /* Clear of the storey scale at the right edge; the attribution wraps at its bar on the narrowest phones. */
    max-width: calc(100% - 2 * var(--gutter) - 44px);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    /* Far enough that the reach of the attribution's links stops short of the switch. */
    gap: 12px;
    pointer-events: none;
    animation: rise-in 640ms var(--ease-out) 300ms both;
  }
  .ground > * {
    pointer-events: auto;
  }
  .ground > .credit {
    min-height: 20px;
    pointer-events: none;
  }
  .leaving > .ground {
    transform: translateY(20px);
  }
  .maponoff {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 44px;
    padding: 0 15px 0 12px;
    border-radius: 999px;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--ink-2);
    transition:
      transform 180ms var(--ease-out),
      color 180ms;
  }
  .maponoff:active {
    transform: scale(0.96);
  }
  .maponoff.on {
    color: var(--ink);
  }
  .maponoff path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .maponoff .sheet-of {
    fill: transparent;
    transition: fill 180ms;
  }
  .maponoff.on .sheet-of {
    fill: rgb(var(--ink-rgb) / 0.12);
  }
  /* Struck through while the block stands on the plain table. */
  .maponoff .off {
    stroke-dasharray: 19 19;
    stroke-dashoffset: 0;
    transition: stroke-dashoffset 260ms var(--ease-out);
  }
  .maponoff.on .off {
    stroke-dashoffset: 19;
  }

  /* ── The bottom of a phone ── */
  .dock {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0 calc(var(--gutter) + var(--safe-r)) calc(var(--gutter) + var(--safe-b)) calc(var(--gutter) + var(--safe-l));
    /* Never taller than the room under the band (a zoomed page, a short screen): it scrolls rather than cover the block's name. */
    max-height: calc(100dvh - var(--band, 0px) - 8px);
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    animation: rise-in 640ms var(--ease-out) 180ms both;
  }
  .dock::-webkit-scrollbar {
    display: none;
  }
  .sheet {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .dock .sheet {
    gap: 8px;
    padding: 8px 10px 10px;
    border-radius: 24px;
  }

  /* ── The way in ── */
  .cta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 52px;
    padding-top: 10px;
    border-top: 0.5px solid var(--line-soft);
  }
  .dock .cta {
    min-height: 48px;
    padding-top: 8px;
  }
  .faces {
    font-size: 14px;
    color: var(--ink-2);
    white-space: nowrap;
    animation: fade-in 300ms var(--ease-out) both;
  }
  .faces strong {
    font-weight: 600;
    color: var(--ink);
  }
  .faces .num {
    color: var(--ink);
    font-size: 13.5px;
  }
  .enter {
    animation: enter-in 520ms var(--spring) both;
  }
  @keyframes enter-in {
    from {
      opacity: 0;
      transform: translateY(10px) scale(0.94);
    }
  }
  .prompt {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    font-size: 14.5px;
    font-weight: 600;
    letter-spacing: -0.008em;
  }
  /* A tap, drawn as the ring a finger leaves. */
  .tap {
    position: relative;
    flex: none;
    width: 12px;
    height: 12px;
    margin-left: 4px;
    border-radius: 50%;
    background: var(--sun);
  }
  .tap::after {
    content: '';
    position: absolute;
    inset: -6px;
    border-radius: 50%;
    border: 1.5px solid var(--sun);
    animation: ring 1600ms var(--ease-out) infinite;
  }
  @keyframes ring {
    from {
      opacity: 0.9;
      transform: scale(0.4);
    }
    to {
      opacity: 0;
      transform: scale(1.6);
    }
  }
  /* With less motion asked for, the ring a finger leaves is drawn still. */
  @media (prefers-reduced-motion: reduce) {
    .tap::after {
      animation: none;
      opacity: 0.55;
      transform: scale(1.1);
    }
  }

  /* ── A wide screen: the words take the left, as on the poster ── */
  .panel {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(var(--gutter) + 40px + var(--safe-l));
    width: min(420px, 34vw);
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 28px;
    pointer-events: none;
  }
  .panel > * {
    pointer-events: auto;
    animation: rise-in 640ms var(--ease-out) both;
  }
  .panel > :nth-child(2) {
    animation-delay: 120ms;
  }
  .panel > :nth-child(3) {
    animation-delay: 200ms;
  }
  .who.big {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 22px;
  }
  .big .back {
    width: auto;
    padding: 0 16px 0 11px;
    font-weight: 600;
    font-size: 14px;
  }
  .big .blk {
    font-size: clamp(96px, 9vw, 136px);
    margin-left: -0.03em;
  }
  .big .road {
    margin-top: 12px;
    font-size: 22px;
  }
  .big .facts {
    margin-top: 4px;
    font-size: 14px;
  }
  .wide .disclose {
    font-size: 12px;
  }
  .wide .cta {
    justify-content: flex-start;
    gap: 18px;
  }
  /* Under the outline, and down to the band at the bottom. */
  .wide .scale {
    top: calc(var(--gutter) + var(--safe-t) + 214px);
    right: calc(var(--gutter) + 8px + var(--safe-r));
  }
  /*
   * The band along the bottom: the sun, and the storey at the foot of the scale. Its height is the bottom inset.
   * Where the two do not fit side by side, the storey drops below the sun, still at the right under the scale.
   */
  .bs > .base {
    position: absolute;
    right: calc(var(--gutter) + var(--safe-r));
    bottom: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 12px 24px;
    padding-bottom: calc(var(--gutter) + var(--safe-b));
    pointer-events: none;
    animation: rise-in 640ms var(--ease-out) 240ms both;
  }
  /* Wide enough that the day's arc keeps about 110 px beside the time, Now and play; narrower, the storey drops below. */
  .sun {
    flex: 1 1 340px;
    max-width: 440px;
    pointer-events: auto;
  }
  .base :global(.readout) {
    margin-left: auto;
  }
</style>
