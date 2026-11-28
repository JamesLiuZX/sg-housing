<script lang="ts">
  import type { Session } from './session.svelte';

  /**
   * The standing disclosure, "Computer-generated model, not a photograph",
   * as a way into how Blk works (the method sheet). It takes the size, colour
   * and place of the line it sits in; only the dotted underline says it can
   * be pressed. Its reach for a finger runs down into the space below the
   * line rather than up, so it never covers the controls above it.
   */
  let {
    session,
    typical = false
  }: {
    session: Session;
    /** Where nothing else on screen says the layout is typical (the walk, which looks most like a photograph), the line says so. */
    typical?: boolean;
  } = $props();
</script>

<button class="said" onclick={() => (session.sheet = 'method')} aria-haspopup="dialog" title="How Blk works"
  >{typical ? 'Computer-generated model of a typical layout, not a photograph' : 'Computer-generated model, not a photograph'}</button
>

<style>
  .said {
    position: relative;
    display: inline;
    padding: 0;
    pointer-events: auto;
    font: inherit;
    letter-spacing: inherit;
    color: inherit;
    text-align: left;
    text-decoration: underline dotted;
    text-decoration-color: var(--ink-3);
    text-underline-offset: 3px;
    text-shadow: inherit;
  }
  /* About 44 px to the finger over the space round the line, without moving a word. */
  .said::before {
    content: '';
    position: absolute;
    inset: -6px -6px -24px;
  }
  @media (hover: hover) {
    .said:hover {
      color: var(--ink);
      text-decoration-color: currentColor;
    }
  }
</style>
