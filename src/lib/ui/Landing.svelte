<script lang="ts">
  import type { AddressHit } from '../data';
  import { arrivalOf, shortlist, type Saved } from '../shortlist.svelte';
  import { readParams } from './params';
  import { roadName, storeyTag, typeWords } from './place';
  import Search from './Search.svelte';
  import type { Arrival, Session } from './session.svelte';

  /**
   * The poster. The flat is already on screen behind it as a line drawing;
   * this says what it is in as few words as possible, and offers the way
   * in: a block by its address or a listing pasted in, the bundled block that
   * needs no network, or the typical flat. Someone coming back finds the last
   * flat they looked at and their shortlist first. On a phone, the poster's
   * words step aside while the field is in use, so the list has the room
   * above the keyboard. The footnote says what this is, and opens how it works.
   */
  let {
    session,
    leaving,
    wide,
    finding,
    trouble,
    height = $bindable(0),
    onstart,
    ondemo,
    onpick
  }: {
    session: Session;
    leaving: boolean;
    wide: boolean;
    finding: string | null;
    trouble: string | null;
    height?: number;
    onstart: () => void;
    ondemo: () => void;
    onpick: (hit: AddressHit, want: Arrival) => void;
  } = $props();

  let seeking = $state(false);
  /** The list of blocks or a pasted listing is open over the field: on a wide screen it takes the words' place only then. */
  let showing = $state(false);
  const aside = $derived(wide ? showing : seeking);

  // ── Coming back ──
  const last = $derived(shortlist.last);
  const saved = $derived(shortlist.list.length);
  /**
   * The ways in that need nothing typed, never more than three, so the poster stays a poster above the search. A
   * returning visitor's own flats come first: the last one looked at, then the shortlist. Then the bundled block, which
   * needs no network. The typical flat comes last, and is the one left out when a visitor has both of their own: the
   * bundled block leads to typical layouts too, standing in a real block, and anyone new still sees both.
   */
  const ways = $derived.by(() => {
    const own = [...(last ? (['last'] as const) : []), ...(saved > 0 ? (['shortlist'] as const) : [])];
    return [...own, 'demo' as const, ...(own.length < 2 ? (['typical'] as const) : [])];
  });

  /** A saved flat opens as a link to it would: its block, with its storey, side and type chosen. */
  function openSaved(s: Saved): void {
    const a = arrivalOf(s);
    if (a) return onpick(a.hit, a.want);
    const facing = readParams(`?${s.key}`).facing;
    if (facing !== null) session.turn(facing);
    onstart();
  }
  $effect(() => {
    shortlist.opener = openSaved;
    return () => {
      if (shortlist.opener === openSaved) shortlist.opener = null;
    };
  });
</script>

<section class="poster" class:leaving class:wide class:seeking={aside} bind:clientHeight={height} aria-label="Blk">
  <div class="words" aria-hidden={aside}>
    <p class="tag num" style="--i:0">TYPICAL 4-ROOM BTO · 93 m²</p>
    <h1 class="mark" style="--i:1" tabindex="-1" data-focus aria-label="Blk">BLK</h1>
    <p class="line" style="--i:2">A showflat for every flat.</p>
    <p class="say" style="--i:3">Walk it at true scale. See where the sun falls, and what HDB’s rules say about each wall.</p>
  </div>
  <div class="go" style="--i:4">
    <!-- The list opens upward on any screen, into the room the words leave, so it never runs off the bottom. -->
    <Search {finding} {trouble} up bind:seeking bind:showing {onpick} />
  </div>
  <div class="alts" style="--i:5">
    {#each ways as way (way)}
      <!-- The visitor's own flats come from what the device kept: a record that cannot be drawn takes only its own button with it, never the poster. -->
      {#if way === 'last' && last}
        <!-- The flat looked at last, one tap from its block. -->
        <svelte:boundary>
          <button class="alt" onclick={() => openSaved(last)} disabled={leaving}>
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M8 5.5 4.5 9 8 12.5M4.8 9H12a4 4 0 0 1 0 8h-1.5" />
            </svg>
            <span class="two">
              <span>Back to Blk {last.place?.blk}{#if last.storey}&nbsp;<span class="num">{storeyTag(last.storey)}</span>{/if}</span>
              <span class="sub">{last.place ? roadName(last.place.road) : ''} · {typeWords(last.flatType)}</span>
            </span>
            <svg class="nudge" width="16" height="16" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12M10 4l5 5-5 5" /></svg>
          </button>
          {#snippet failed()}{/snippet}
        </svelte:boundary>
      {:else if way === 'shortlist'}
        <svelte:boundary>
          <button class="alt" onclick={() => (session.sheet = 'shortlist')} disabled={leaving} aria-haspopup="dialog">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5.5 3.5h9v14L10 14l-4.5 3.5v-14Z" />
            </svg>
            <span>Your shortlist <span class="count num">{saved}</span></span>
            <svg class="nudge" width="16" height="16" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12M10 4l5 5-5 5" /></svg>
          </button>
          {#snippet failed()}{/snippet}
        </svelte:boundary>
      {:else if way === 'demo'}
        <button class="alt" onclick={ondemo} disabled={leaving}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M5 17.5V3.5h7v14M12 8h3.5v9.5M3 17.5h14" />
            <path class="lit" d="M7.4 6.4h2.2M7.4 9.4h2.2M7.4 12.4h2.2" />
          </svg>
          <span>Try Blk 440A Clementi Ave 3</span>
          <svg class="nudge" width="16" height="16" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12M10 4l5 5-5 5" /></svg>
        </button>
      {:else if way === 'typical'}
        <button class="alt" onclick={onstart} disabled={leaving}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 4.5h14v11H3zM10 4.5v6.2M10 13v2.5M3 10.5h4.4" />
          </svg>
          <span>Walk a typical 4-room</span>
          <svg class="nudge" width="16" height="16" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12M10 4l5 5-5 5" /></svg>
        </button>
      {/if}
    {/each}
  </div>
  <p class="foot" style="--i:6">
    Computer-generated models of typical layouts, on HDB’s open data and OneMap’s street map. Not affiliated with HDB.
    <button class="how" onclick={() => (session.sheet = 'method')} aria-haspopup="dialog">How Blk works</button>
  </p>
</section>

<style>
  .poster {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 56px calc(var(--gutter) + 12px + var(--safe-r)) calc(18px + var(--safe-b)) calc(var(--gutter) + 12px + var(--safe-l));
    /*
     * The drawing fades into the paper under the words, so lines never run through type. The sky's own colours are set
     * on the sky alone (atmosphere.ts), so the fade is the theme's surface, partly clear: paper by day, ink at night.
     */
    background: linear-gradient(to bottom, rgb(var(--surface-rgb) / 0), rgb(var(--surface-rgb) / 0.72) 30%);
    pointer-events: none;
  }
  .poster > :not(.words),
  .words > * {
    pointer-events: auto;
    animation: rise-in 700ms var(--ease-out) both;
    animation-delay: calc(240ms + var(--i) * 70ms);
    transition:
      opacity 320ms var(--ease-in),
      transform 420ms var(--ease-in);
    transition-delay: calc((6 - var(--i)) * 34ms);
  }
  .poster.leaving > :not(.words),
  .poster.leaving .words > * {
    opacity: 0;
    transform: translateY(-18px);
  }
  /* Searching on a phone: the words step back and the list takes their place above the field. */
  .seeking .words > * {
    opacity: 0;
    transform: translateY(-10px);
    pointer-events: none;
    transition:
      opacity 220ms var(--ease-out),
      transform 320ms var(--ease-out);
    transition-delay: 0ms;
  }

  .tag {
    font-size: 11px;
    letter-spacing: 0.08em;
    color: var(--ink-2);
    margin-bottom: 2px;
  }
  .mark {
    font: 700 clamp(104px, 31vw, 168px) / 0.8 var(--font-mark);
    letter-spacing: -0.01em;
    margin: 0 0 0 -0.045em;
    /* Painted on, like the number on the side of a block. */
    color: var(--ink);
  }
  .line {
    font: 600 22px/1.2 var(--font-ui);
    letter-spacing: -0.015em;
    margin-top: 12px;
  }
  .say {
    max-width: 30ch;
    margin-top: 6px;
    color: var(--ink-2);
    font-size: 15px;
    line-height: 1.45;
  }
  /* The list and the panel open over the ways in below: the rise-in animation gives each its own stacking context, so this one is put on top. */
  .go {
    position: relative;
    z-index: 1;
    margin-top: 18px;
  }

  /* Two quiet ways in that need nothing typed. */
  .alts {
    display: flex;
    flex-direction: column;
    margin-top: 8px;
    max-width: 460px;
  }
  .alt {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 46px;
    padding: 0 6px 0 18px;
    border-radius: 14px;
    font-size: 14.5px;
    font-weight: 500;
    letter-spacing: -0.005em;
    text-align: left;
    transition:
      background-color 160ms,
      transform 160ms var(--ease-out);
  }
  .alt + .alt {
    box-shadow: inset 0 0.5px 0 var(--line-soft);
  }
  .alt:active {
    transform: scale(0.98);
  }
  .alt > span {
    flex: 1;
    min-width: 0;
  }
  /* The last flat: where it is, and under it what it is. */
  .two {
    display: flex;
    flex-direction: column;
    padding: 6px 0;
  }
  .two > span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .two .num {
    font-size: 13.5px;
  }
  .two .sub {
    margin-top: 1px;
    font-size: 12.5px;
    font-weight: 400;
    color: var(--ink-2);
  }
  .count {
    display: inline-grid;
    place-items: center;
    min-width: 22px;
    height: 20px;
    margin-left: 6px;
    padding: 0 6px;
    border-radius: 999px;
    background: rgb(var(--ink-rgb) / 0.08);
    font-size: 12px;
    vertical-align: 1px;
  }
  .alt svg {
    flex: none;
    fill: none;
    stroke: var(--ink-2);
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .alt svg .lit {
    stroke: var(--sun);
    stroke-width: 1.6;
  }
  .alt .nudge {
    stroke: currentColor;
    stroke-width: 1.7;
    margin-right: 10px;
    transition: transform 260ms var(--spring-snappy);
  }
  @media (hover: hover) {
    .alt:hover {
      background: rgb(var(--ink-rgb) / 0.05);
    }
    .alt:hover .nudge {
      transform: translateX(3px);
    }
  }

  .foot {
    margin-top: 12px;
    padding: 0 18px;
    max-width: 48ch;
    font-size: 11.5px;
    line-height: 1.4;
    color: var(--ink-2);
    text-wrap: balance;
  }
  /* How it works: a word in the footnote, with 44 px to the finger over the space round it. */
  .how {
    position: relative;
    display: inline;
    font-weight: 600;
    color: var(--ink);
    text-decoration: underline;
    text-decoration-color: var(--ink-3);
    text-underline-offset: 3px;
    white-space: nowrap;
  }
  .how::before {
    content: '';
    position: absolute;
    inset: -14px -8px;
  }
  @media (hover: hover) {
    .how:hover {
      text-decoration-color: currentColor;
    }
  }

  .poster.wide {
    top: 0;
    right: auto;
    width: min(640px, 44vw);
    min-width: 400px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 0 0 0 calc(var(--gutter) + 40px);
    background: none;
  }
  .wide .mark {
    font-size: clamp(170px, 17vw, 260px);
  }
  .wide .line {
    font-size: 30px;
    margin-top: 22px;
  }
  .wide .say {
    font-size: 17px;
    margin-top: 12px;
    max-width: 34ch;
  }
  .wide .go {
    margin-top: 30px;
  }
  .wide .alts {
    margin-top: 12px;
  }
  .wide .foot {
    margin-top: 20px;
    font-size: 12px;
  }
</style>
