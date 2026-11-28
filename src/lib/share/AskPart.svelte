<script lang="ts">
  import type { Session } from '../ui/session.svelte';
  import Source from '../ui/Source.svelte';
  import { letterFor, questionsFor } from './questions';
  import { copyText, openShare, whatsappUrl } from './send';
  import { inTelegram } from './telegram';

  /**
   * Questions for the agent, from what Blk knows about the flat on screen.
   * Each can be left out; one tap sends the rest to WhatsApp, written as a
   * short, courteous message in the buyer's voice, or copies them.
   */
  let { session }: { session: Session } = $props();

  // The flat as it was when the sheet opened; nothing changes under the sheet.
  // svelte-ignore state_referenced_locally
  const asked = questionsFor(session);
  let chosen = $state(asked.map(() => true));
  const picked = $derived(asked.filter((_, i) => chosen[i]));
  const letter = $derived(letterFor(session, picked));
  const wa = $derived(whatsappUrl(letter));
  let copied = $state(false);
  let failed = $state(false);

  let reset: ReturnType<typeof setTimeout> | undefined;
  async function copy(): Promise<void> {
    clearTimeout(reset);
    failed = !(await copyText(letter));
    copied = !failed;
    if (copied) reset = setTimeout(() => (copied = false), 2400);
  }

  function via(e: MouseEvent): void {
    if (!picked.length) {
      e.preventDefault();
      return;
    }
    if (!inTelegram) return;
    e.preventDefault();
    openShare(wa);
  }
</script>

<div class="ask">
  <p class="lead">Before a viewing, ask the agent what a model cannot tell you. Written from what Blk knows about this flat; leave out any you do not need.</p>

  <ol class="qs">
    {#each asked as q, i (q.id)}
      <li class:off={!chosen[i]}>
        <label>
          <input type="checkbox" bind:checked={chosen[i]} />
          <span class="box" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 14 14"><path d="m3 7.3 2.6 2.6L11 4.4" /></svg>
          </span>
          <span class="text">{q.text}</span>
        </label>
        {#if q.source}
          <div class="src"><Source by={q.source.by} via={q.source.via} href={q.source.href} asOf={q.source.asOf} note={q.source.note} /></div>
        {/if}
      </li>
    {/each}
  </ol>

  <div class="ways">
    <a
      class="btn btn-primary send"
      class:idle={!picked.length}
      href={wa}
      target="_blank"
      rel="noopener noreferrer"
      aria-disabled={!picked.length}
      onclick={via}
    >
      Send in WhatsApp
      <span class="visually-hidden">(opens WhatsApp)</span>
    </a>
    <button class="copy glass" onclick={copy} disabled={!picked.length} aria-live="polite">{copied ? 'Copied' : 'Copy'}</button>
  </div>
  {#if failed}
    <p class="note" role="status">The clipboard is out of reach here. Press and hold the questions to copy them.</p>
  {/if}
</div>

<style>
  .ask {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-top: 4px;
  }
  .lead {
    font-size: 13.5px;
    line-height: 1.42;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .qs {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 0.5px solid var(--line-soft);
  }
  .qs li {
    padding: 10px 0;
    border-bottom: 0.5px solid var(--line-soft);
    transition: opacity 200ms;
  }
  .qs li.off .text {
    color: var(--ink-2);
    text-decoration: line-through;
    text-decoration-color: var(--ink-3);
  }
  label {
    display: grid;
    grid-template-columns: 22px 1fr;
    gap: 12px;
    align-items: start;
    min-height: 44px;
    cursor: pointer;
  }
  input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }
  /* A box drawn in ink, ticked when the question goes. */
  .box {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    margin-top: 1px;
    border-radius: 7px;
    border: 1.5px solid var(--ink-3);
    color: var(--surface);
    transition:
      background-color 180ms,
      border-color 180ms;
  }
  .box path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.9;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0;
    transition: opacity 160ms;
  }
  input:checked + .box {
    background: var(--ink);
    border-color: var(--ink);
  }
  input:checked + .box path {
    opacity: 1;
  }
  input:focus-visible + .box {
    outline: 2px solid var(--ink);
    outline-offset: 3px;
  }
  .text {
    font-size: 14px;
    line-height: 1.42;
    text-wrap: pretty;
    user-select: text;
    -webkit-user-select: text;
  }
  .src {
    padding-left: 34px;
  }

  .ways {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 8px;
  }
  .send {
    text-decoration: none;
  }
  .send.idle {
    opacity: 0.5;
    cursor: default;
  }
  .copy {
    min-width: 96px;
    height: 48px;
    padding: 0 20px;
    border-radius: 999px;
    font-weight: 600;
    font-size: 14px;
    transition: transform 180ms var(--ease-out);
  }
  .copy:active {
    transform: scale(0.96);
  }
  .copy:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .note {
    font-size: 12.5px;
    color: var(--ink-2);
  }
</style>
