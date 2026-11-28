<script lang="ts">
  import { shortlist } from '../shortlist.svelte';
  import Disclosure from './Disclosure.svelte';
  import { roadName, storeyTag, typeWords } from './place';
  import type { Session } from './session.svelte';

  /**
   * Which flat this is, in the words of its address: "Blk 440A · #25 ·
   * 4-room · 87 m²", with the layout standing in for it named underneath.
   * The typical flat keeps its own title. The way back to the block sits
   * first, where a thumb or a reader starts; keeping and sending the flat sit
   * last, at the right edge, under the right thumb.
   *
   * On a phone the bar is a small title block: the way back, the block's
   * number and the two actions across the top, the flat and the standing
   * line hung under the number. On a wide screen it is one line.
   */
  let {
    session,
    onback,
    bottom = $bindable(0)
  }: {
    session: Session;
    onback: (() => void) | null;
    /** Where the bar ends, px from the top of the screen: the model is framed below it. */
    bottom?: number;
  } = $props();

  let bar = $state<HTMLElement>();
  let barH = $state(0);
  $effect(() => {
    void barH;
    bottom = bar ? Math.round(bar.offsetTop + bar.offsetHeight) : 0;
  });

  const hit = $derived(session.place?.hit ?? null);
  const plan = $derived(session.plan);
  const option = $derived(session.option);
  /** The flat's own area from the block's records, when they give one. */
  const area = $derived(option?.areaSqm ?? null);
  const fit = $derived(session.candidate && session.candidate.fit !== 'good' ? 'Closest typical layout' : 'Typical layout');
  // Said only when the stand-in is noticeably bigger or smaller than the real flat.
  const differs = $derived(area !== null && Math.abs(area - plan.areaSqm) >= 3);
  /** A few blocks have no street on record; the line then ends with the layout. */
  const road = $derived(hit?.road ? roadName(hit.road) : '');
  const saved = $derived(shortlist.has(session));
  /** A flat in a block goes back to its block; the typical flat, which has none, to the search. */
  const backWords = $derived(session.place ? 'Back to block' : 'Back to search');
</script>

<!-- data-avoid: room labels keep clear of it. -->
<header class="bar" class:back={!!onback} data-avoid bind:this={bar} bind:clientHeight={barH}>
  {#if onback}
    <button class="out glass" onclick={onback} aria-label={backWords}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M11 4 6 9l5 5" /></svg>
      <span class="word">{backWords}</span>
    </button>
  {/if}
  <!-- The flat's heading, where focus lands on arriving in it. -->
  {#if hit}
    <h1 class="mark" tabindex="-1" data-focus aria-label="Block {hit.blk}, storey {session.storey}">Blk {hit.blk}</h1>
  {:else}
    <h1 class="mark" tabindex="-1" data-focus aria-label="A typical flat">BLK</h1>
  {/if}
  <span class="rule" aria-hidden="true"></span>
  <p class="what">
    {#if hit && option}
      <span class="title"
        ><span class="num">{storeyTag(session.storey)}</span> · {typeWords(option.flatType)}{#if area}{' · '}<span class="num">{area}</span>&nbsp;m²{/if}</span
      >
      <span class="sub" title="Typical layout for this flat type, not this flat's own floor plan."
        >{fit}{#if differs}&nbsp;of <span class="num">{plan.areaSqm}</span>&nbsp;m²{/if}{#if road}{' · '}{road}{/if}</span
      >
    {:else}
      <span class="title">{plan.title} · <span class="num">{plan.areaSqm}</span>&nbsp;m²</span>
      <span class="sub">{plan.subtitle}</span>
    {/if}
  </p>
  <!-- A standing disclosure. It stays on screen in every state. -->
  <p class="model"><Disclosure {session} /></p>
  <!-- What you can do with the flat on screen: keep it (a flat in a block, which a shortlist compares), or send it. -->
  <div class="acts">
    {#if hit}
      <button class="act glass" class:on={saved} aria-pressed={saved} aria-label={saved ? 'Remove from shortlist' : 'Save to shortlist'} onclick={() => shortlist.toggle(session)}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4.5 2.5h9v13L9 12l-4.5 3.5v-13Z" /></svg>
        <span class="word" aria-hidden="true">{saved ? 'Saved' : 'Save'}</span>
      </button>
    {/if}
    <button class="act glass" aria-label="Share this flat" aria-haspopup="dialog" onclick={() => (session.sheet = 'share')}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 11.5V2.5M5.5 5.5 9 2l3.5 3.5M3.5 9.5v5h11v-5" /></svg>
      <span class="word" aria-hidden="true">Share</span>
    </button>
  </div>
</header>

<style>
  .bar {
    position: absolute;
    top: calc(var(--gutter) + var(--safe-t));
    left: calc(var(--gutter) + 4px + var(--safe-l));
    right: calc(var(--gutter) + var(--safe-r));
    display: grid;
    /* A phone: the number and the actions across the top; the flat and the standing line hung under the number. */
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas:
      'mark . acts'
      'what what what'
      'model model model';
    align-items: center;
    column-gap: 10px;
    pointer-events: none;
    animation: fade-in 600ms var(--ease-out) both;
    /* The model can be turned and zoomed under the bar; a paper halo keeps the words readable over it. */
    text-shadow:
      0 0 2px var(--surface),
      0 0 6px var(--surface),
      0 0 12px rgb(var(--surface-rgb) / 0.8);
  }
  .bar.back {
    left: calc(var(--gutter) + var(--safe-l));
    grid-template-columns: 44px auto minmax(0, 1fr) auto;
    grid-template-areas:
      'out mark . acts'
      '. what what what'
      '. model model model';
  }
  .out {
    grid-area: out;
    pointer-events: auto;
    display: inline-grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 999px;
    text-shadow: none;
    transition: transform 180ms var(--ease-out);
  }
  .out:active {
    transform: scale(0.94);
  }
  .out path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .word {
    display: none;
  }
  .mark {
    grid-area: mark;
    margin: 0;
    font: 700 30px/0.8 var(--font-mark);
    letter-spacing: 0.005em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .rule {
    grid-area: rule;
    display: none;
    width: 1px;
    height: 24px;
    background: var(--line);
  }
  .what {
    grid-area: what;
    display: flex;
    flex-direction: column;
    margin-top: 2px;
    line-height: 1.25;
    min-width: 0;
  }
  .title {
    font-weight: 600;
    font-size: 14px;
    letter-spacing: -0.005em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .title .num {
    font-weight: 500;
    font-size: 13px;
  }
  .sub {
    font-size: 12px;
    color: var(--ink-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub .num {
    font-size: 11.5px;
  }
  .model {
    grid-area: model;
    margin-top: 5px;
    font-size: 11px;
    letter-spacing: 0.01em;
    color: var(--ink-2);
  }
  .acts {
    grid-area: acts;
    display: flex;
    gap: 8px;
    pointer-events: auto;
  }
  .act {
    display: inline-grid;
    grid-auto-flow: column;
    place-items: center;
    gap: 6px;
    min-width: 44px;
    height: 44px;
    border-radius: 999px;
    color: var(--ink);
    text-shadow: none;
    transition: transform 180ms var(--ease-out);
  }
  .act:active {
    transform: scale(0.94);
  }
  .act svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .act.on svg {
    fill: currentColor;
  }

  /* Wide enough for one line: way back, number, flat, standing line, then the actions with their words. */
  @media (min-width: 960px) {
    .bar,
    .bar.back {
      left: calc(var(--gutter) + var(--safe-l));
      grid-template-areas: 'out mark rule what model acts';
      grid-template-columns: auto auto auto minmax(0, 1fr) auto auto;
      column-gap: 14px;
    }
    .bar:not(.back) {
      left: calc(var(--gutter) + 4px + var(--safe-l));
      grid-template-areas: 'mark rule what model acts';
      grid-template-columns: auto auto minmax(0, 1fr) auto auto;
    }
    .rule {
      display: block;
    }
    .what {
      margin-top: 0;
    }
    .out {
      display: inline-flex;
      gap: 6px;
      width: auto;
      padding: 0 16px 0 11px;
      font-weight: 600;
      font-size: 14px;
      letter-spacing: -0.005em;
    }
    .word {
      display: inline;
    }
    .act {
      padding: 0 16px 0 13px;
      font-weight: 600;
      font-size: 14px;
      letter-spacing: -0.005em;
    }
    .mark {
      font-size: 34px;
    }
    .model {
      margin-top: 0;
      justify-self: end;
      font-size: 12px;
    }
  }
</style>
