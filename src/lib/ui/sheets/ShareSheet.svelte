<script lang="ts">
  import type { Viewer } from '../../engine/Viewer';
  import AskPart from '../../share/AskPart.svelte';
  import CheckPart from '../../share/CheckPart.svelte';
  import SendPart from '../../share/SendPart.svelte';
  import type { Session } from '../session.svelte';

  /**
   * Share. Send this flat to someone: a link that opens on exactly this view, a picture, and questions to ask the agent.
   *
   * Shown inside the shared Sheet by Sheets.svelte, which supplies the title
   * and the way to close. This file is the whole of the sheet's content.
   *
   * Three parts, one at a time, switched like the lens dial: Send (the
   * picture and the ways out), Ask the agent (questions from what Blk knows),
   * Check an agent (CEA's register). All three stay made while the sheet is
   * open, so the picture is drawn once and a check is not lost, and they
   * share one cell, so switching never moves the tabs.
   */
  let { session, viewer }: { session: Session; viewer: Viewer | null } = $props();

  type Part = 'send' | 'ask' | 'check';
  const PARTS: { id: Part; label: string }[] = [
    { id: 'send', label: 'Send' },
    { id: 'ask', label: 'Ask the agent' },
    { id: 'check', label: 'Check an agent' }
  ];
  let part = $state<Part>('send');
  const index = $derived(PARTS.findIndex((p) => p.id === part));
  let tabs = $state<HTMLElement>();

  function onkey(e: KeyboardEvent): void {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    part = PARTS[(index + step + PARTS.length) % PARTS.length].id;
    tabs?.querySelectorAll<HTMLButtonElement>('[role=tab]')[PARTS.findIndex((p) => p.id === part)]?.focus();
  }
</script>

<div class="parts glass" role="tablist" aria-label="Share" tabindex="-1" bind:this={tabs} onkeydown={onkey}>
  <span class="thumb" style:transform="translateX({index * 100}%)" aria-hidden="true"></span>
  {#each PARTS as p (p.id)}
    <button
      role="tab"
      id="share-tab-{p.id}"
      aria-selected={part === p.id}
      aria-controls="share-part-{p.id}"
      tabindex={part === p.id ? 0 : -1}
      class:on={part === p.id}
      onclick={() => (part = p.id)}>{p.label}</button
    >
  {/each}
</div>

<!-- The three parts share one cell, so the sheet keeps the tallest one's height and the tabs stay under the finger. -->
<div class="panels">
  <div class="panel" class:off={part !== 'send'} inert={part !== 'send'} role="tabpanel" id="share-part-send" aria-labelledby="share-tab-send">
    <SendPart {session} {viewer} />
  </div>
  <div class="panel" class:off={part !== 'ask'} inert={part !== 'ask'} role="tabpanel" id="share-part-ask" aria-labelledby="share-tab-ask">
    <AskPart {session} />
  </div>
  <div class="panel" class:off={part !== 'check'} inert={part !== 'check'} role="tabpanel" id="share-part-check" aria-labelledby="share-tab-check">
    <CheckPart />
  </div>
</div>

<style>
  .parts {
    position: relative;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    height: 44px;
    margin: 2px 0 14px;
    padding: 3px;
    border-radius: 999px;
    box-shadow: none;
  }
  .thumb {
    position: absolute;
    top: 3px;
    bottom: 3px;
    left: 3px;
    width: calc((100% - 6px) / 3);
    border-radius: 999px;
    background: var(--ink);
    transition: transform 460ms var(--spring-snappy);
  }
  button {
    position: relative;
    border-radius: 999px;
    padding: 0 6px;
    font-weight: 600;
    font-size: 13.5px;
    letter-spacing: -0.01em;
    white-space: nowrap;
    color: var(--ink-2);
    transition: color 240ms;
  }
  button.on {
    color: var(--surface);
  }
  .panels {
    display: grid;
  }
  .panel {
    grid-area: 1 / 1;
    min-width: 0;
  }
  /* Out of sight and out of reach (inert), but still holding its height in the cell. */
  .panel.off {
    visibility: hidden;
  }
  .panel:not(.off) {
    animation: fade-in 260ms var(--ease-out) both;
  }
</style>
