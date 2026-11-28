<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import type { Wall } from '../plan/types';
  import LensDial from './LensDial.svelte';
  import { ms } from './motion';
  import RulesPanel from './RulesPanel.svelte';
  import type { Session } from './session.svelte';
  import SpacePanel from './SpacePanel.svelte';
  import SunPanel from './SunPanel.svelte';

  /**
   * Everything at the bottom of the screen: the lens dial, and above it the
   * few controls that belong to the lens in use. Its height is reported so
   * the engine can centre the model in what is left.
   */
  let {
    session,
    wide = false,
    top = 0,
    height = $bindable(0),
    right = $bindable(0),
    onwalk,
    onselect,
    onclear
  }: {
    session: Session;
    /** A wide screen: the dock is a column on the left, as the block stage's words are, and the model takes the rest. */
    wide?: boolean;
    /** On a wide screen, where the column starts: under the top bar, px. */
    top?: number;
    /** On a phone, the room the dock takes along the bottom, px. */
    height?: number;
    /** On a wide screen, where the dock's column ends on the left, px; 0 on a phone. */
    right?: number;
    onwalk: () => void;
    onselect: (wall: Wall) => void;
    onclear: () => void;
  } = $props();

  let dock = $state<HTMLElement>();
  let w = $state(0);
  $effect(() => {
    void w;
    right = wide && dock ? Math.round(dock.offsetLeft + dock.offsetWidth) : 0;
  });
</script>

<!-- data-avoid: room labels keep clear of it. -->
<div class="dock" class:wide style:--top="{top}px" data-avoid bind:this={dock} bind:clientHeight={height} bind:clientWidth={w}>
  <div class="panel">
    {#key session.lens}
      <div class="swap" in:fly={{ y: 16, duration: ms(420), delay: ms(110) }} out:fade={{ duration: ms(110) }}>
        {#if session.lens === 'space'}
          <SpacePanel {session} {onwalk} />
        {:else if session.lens === 'sun'}
          <SunPanel {session} />
        {:else}
          <RulesPanel {session} {onselect} {onclear} />
        {/if}
      </div>
    {/key}
  </div>
  <LensDial lens={session.lens} onchange={(l) => (session.lens = l)} />
</div>

<style>
  .dock {
    position: absolute;
    /* Centred by its margins, not a transform, so the rise-in's transform never moves it sideways. */
    left: 0;
    right: 0;
    margin: 0 auto;
    bottom: 0;
    width: min(100%, 560px);
    padding: 10px calc(var(--gutter) + var(--safe-r)) calc(var(--gutter) + var(--safe-b)) calc(var(--gutter) + var(--safe-l));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    /* Never taller than the room under the top bar (a zoomed page, a short screen): it scrolls rather than run off the top. */
    max-height: calc(100dvh - var(--top, 0px));
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    pointer-events: none;
    animation: rise-in 700ms var(--ease-out) both;
  }
  .dock::-webkit-scrollbar {
    display: none;
  }
  .dock > :global(*) {
    pointer-events: auto;
  }
  /* Old and new panels share one cell while they swap, so the dock never jumps. */
  .panel {
    display: grid;
    width: 100%;
    pointer-events: none;
  }
  .swap {
    grid-area: 1 / 1;
    align-self: end;
    display: flex;
    justify-content: center;
    pointer-events: none;
  }
  .swap > :global(*) {
    pointer-events: auto;
  }

  /*
   * A wide screen: the lens's controls stand in a column on the left, under the top bar, with the dial at its foot,
   * as the block stage's words stand; its right edge is the model's left inset, so the flat gets the rest.
   */
  .dock.wide {
    top: var(--top);
    right: auto;
    margin: 0;
    width: calc(424px + var(--gutter) + var(--safe-l));
    padding: 12px 0 calc(var(--gutter) + var(--safe-b)) calc(var(--gutter) + var(--safe-l));
    max-height: none;
    justify-content: safe center;
    align-items: stretch;
    gap: 12px;
  }
  .dock.wide .swap {
    align-self: center;
  }
  .dock.wide > :global(.dial) {
    align-self: center;
  }
</style>
