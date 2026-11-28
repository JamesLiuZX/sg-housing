<script lang="ts">
  import { corridorWindows, doorFacing, findingsOf, roomFacings, roomOutlook, unbroken } from '../sg/outlook';
  import type { Session } from './session.svelte';

  /**
   * The Space lens: furnished or bare, and the way in. Above them, one quiet
   * row says what the flat looks at and which way it faces: the living room
   * window's outlook from this storey, the living room's bearing and the
   * main door's, walking out. It opens the whole of it in the sheet ('view').
   * The typical flat stands in no block, and the row says so.
   */
  let { session, onwalk }: { session: Session; onwalk: () => void } = $props();

  const facings = $derived(roomFacings(session.plan, session.bearing));
  /** The room the row speaks for: the living room, or the first room looked out of. */
  const main = $derived(facings[0] ?? null);
  const name = $derived.by(() => {
    const n = main ? (session.plan.rooms.find((r) => r.id === main.room)?.name ?? '') : '';
    return /^living$/i.test(n) ? 'Living room' : n;
  });
  const door = $derived(doorFacing(session.plan, session.bearing));
  const line = $derived.by(() => {
    const view = session.outlook;
    if (!main) return null;
    if (!view) {
      const onCorridor = corridorWindows(session.plan).some((id) => session.plan.openings.find((o) => o.id === id)?.room === main.room);
      return onCorridor ? `${name}: opens onto the common corridor` : null;
    }
    const w = roomOutlook(view, session.plan, main.room);
    if (!w) return null;
    const short = findingsOf(w, session.plan, view).short;
    return unbroken(`${name}: ${short[0].toLowerCase()}${short.slice(1)}`);
  });
</script>

<div class="space">
  {#if main}
    <button class="view glass" onclick={() => (session.sheet = 'view')} aria-haspopup="dialog">
      <span class="words">
        {#if session.placed}
          <span class="what">{line}</span>
          <span class="face"
            >Faces {main.faces[0].point} <span class="num">{main.faces[0].deg}°</span
            >{#if door}<span class="sep">{' · '}</span>main door {door.out.point} <span class="num">{door.out.deg}°</span> walking out{/if}</span
          >
        {:else}
          <span class="what">{line ?? 'No block round a typical flat, so no view to work out'}</span>
          <span class="face">Turned to {main.faces[0].point} <span class="num">{main.faces[0].deg}°</span>, which is not a true facing</span>
        {/if}
      </span>
      <svg class="go" width="7" height="10" viewBox="0 0 7 10" aria-hidden="true"><path d="M1.5 1.2 5.3 5l-3.8 3.8" /></svg>
      <span class="visually-hidden">View and facing</span>
    </button>
  {/if}
  <div class="row">
    <div class="seg glass" role="group" aria-label="Furniture">
      <span class="thumb" class:right={!session.furnished} aria-hidden="true"></span>
      <button aria-pressed={session.furnished} class:on={session.furnished} onclick={() => (session.furnished = true)}>Furnished</button>
      <button aria-pressed={!session.furnished} class:on={!session.furnished} onclick={() => (session.furnished = false)}>Bare</button>
    </div>
    <button class="btn btn-primary" onclick={onwalk}>
      Walk inside
      <svg class="nudge" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M3 9h12M10 4l5 5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
  </div>
</div>

<style>
  .space {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
  }

  /* ── What it looks at, which way it faces ── */
  .view {
    display: flex;
    align-items: center;
    gap: 12px;
    width: min(100%, 420px);
    min-height: 48px;
    padding: 7px 16px 7px 16px;
    border-radius: 16px;
    text-align: left;
    transition:
      transform 200ms var(--ease-out),
      background-color 200ms;
  }
  .view:active {
    transform: scale(0.98);
  }
  .words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    line-height: 1.3;
  }
  .what {
    font-size: 13px;
    font-weight: 600;
    letter-spacing: -0.003em;
    text-wrap: pretty;
  }
  .face {
    font-size: 12px;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .face .num {
    font-size: 11.5px;
  }
  .sep {
    color: var(--ink-3);
  }
  .go {
    flex: none;
    fill: none;
    stroke: var(--ink-2);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: transform 260ms var(--spring-snappy);
  }
  @media (hover: hover) {
    .view:hover .go {
      transform: translateX(2px);
      stroke: var(--ink);
    }
  }

  .seg {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    height: 48px;
    padding: 4px;
    border-radius: 999px;
  }
  .seg .thumb {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 4px;
    width: calc((100% - 8px) / 2);
    border-radius: 999px;
    background: rgb(var(--ink-rgb) / 0.1);
    transition: transform 460ms var(--spring-snappy);
  }
  .seg .thumb.right {
    transform: translateX(100%);
  }
  .seg button {
    position: relative;
    padding: 0 16px;
    border-radius: 999px;
    font-weight: 600;
    font-size: 14px;
    color: var(--ink-2);
    transition: color 200ms;
  }
  .seg button.on {
    color: var(--ink);
  }
  /* The switch's padding is no one else's, so each half takes it: 48 px tall to the finger, 40 px to the eye. */
  .seg button::before {
    content: '';
    position: absolute;
    inset: -4px 0;
  }
</style>
