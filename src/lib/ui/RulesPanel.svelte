<script lang="ts">
  import { tick } from 'svelte';
  import type { Wall } from '../plan/types';
  import { CAVEAT, FOR_REAL, OLDER_NOTE, canTry, flatAge, joinedNames, joinedSpace, legendFor, verdictFor, wallLength, wallPlace } from '../sg/rules';
  import type { Session } from './session.svelte';
  import { useWalls } from './walls';

  /**
   * The Rules lens: the colour key, and when a wall is chosen, what HDB says
   * about it. Choosing and clearing go through the engine, so the highlight
   * on the model and this panel never disagree; so does taking a wall down.
   *
   * On a phone it has to leave the model room above it, so a verdict is set
   * tight, in the order a person asks: which wall, the answer as a stamp, one
   * line of why, then what they can do (take it down to see the room opened,
   * or why it stays) and the way to the rule in full. The colour key steps
   * aside while a wall is chosen, since the stamp carries that wall's colour.
   */
  let {
    session,
    onselect,
    onclear
  }: { session: Session; onselect: (wall: Wall) => void; onclear: () => void } = $props();

  const walls$ = useWalls();

  /** Every wall that has a verdict, in plan order, for stepping through without aiming at thin partitions. */
  // svelte-ignore state_referenced_locally
  const walls = session.plan.walls.filter((w) => verdictFor(w));

  const age = $derived(flatAge(session.facts?.yearCompleted, session.template.lease));
  const wall = $derived(session.wall);
  const verdict = $derived(wall ? verdictFor(wall, session.plan, age) : null);
  const down = $derived(!!wall && session.removed.includes(wall.id));
  const joined = $derived(wall && down ? joinedSpace(session.plan, session.removed, wall) : null);
  const place = $derived(wall ? wallPlace(session.plan, wall) : '');
  const legend = $derived(legendFor(session.plan, age));
  const downCount = $derived(session.removed.length);

  /** The panel, the step button of the key, and the verdict's Next: where focus goes when the one it was on is replaced. */
  let panel = $state<HTMLElement>();
  let stepper = $state<HTMLButtonElement>();
  let next = $state<HTMLButtonElement>();

  /** After a change that replaces the control in use, focus goes to `to`, if it was inside the panel (a keyboard). */
  function refocus(to: () => HTMLElement | undefined): void {
    const inside = !!panel && panel.contains(document.activeElement);
    if (inside) void tick().then(() => to()?.focus());
  }

  function step(by: number): void {
    const i = wall ? walls.findIndex((w) => w.id === wall.id) : by > 0 ? -1 : 0;
    if (!wall) refocus(() => next);
    onselect(walls[(i + by + walls.length) % walls.length]);
  }

  function close(): void {
    refocus(() => stepper);
    onclear();
  }

  /** The verdict, spoken once each time it changes, from one live region that stays. */
  const said = $derived(wall && verdict ? `${verdict.title}. ${verdict.answer}.` : '');

  function toggle(): void {
    if (!wall || !canTry(wall)) return;
    if (down) walls$?.restore(wall.id);
    else walls$?.remove(wall.id);
  }

  // The panel eases to the height of its content rather than jumping from wall to wall.
  let inner = $state(0);

  function onkey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && wall && !session.sheet && !e.defaultPrevented) close();
  }
</script>

<svelte:window onkeydown={onkey} />

<section class="rules glass" aria-label="What HDB allows" bind:this={panel}>
  <p class="visually-hidden" aria-live="polite">{said}</p>
  <div class="body" style:height={inner ? `${inner}px` : null}>
    <div class="inner" bind:clientHeight={inner}>
      {#if wall && verdict}
        <article class="verdict">
          <!-- The tools stay the same buttons from wall to wall, so a keyboard keeps its place on them. -->
          <header>
            {#key wall.id}<h2>{verdict.title}</h2>{/key}
            <div class="tools">
              <button class="icon" onclick={() => step(-1)} aria-label="Previous wall">
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M11 4 6 9l5 5" /></svg>
              </button>
              <button class="icon" bind:this={next} onclick={() => step(1)} aria-label="Next wall">
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="m7 4 5 5-5 5" /></svg>
              </button>
              <button class="icon" onclick={close} aria-label="Close">
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="m4.5 4.5 9 9m0-9-9 9" /></svg>
              </button>
            </div>
          </header>
          {#key wall.id}
          <div class="said">
            {#key down}
              <p class="where">
                {#if joined}
                  {joined.rooms.length > 3 ? `${joined.rooms.length} rooms` : joinedNames(joined)}, now one space ·
                  <span class="num">{joined.areaSqm.toFixed(1)}</span>&nbsp;m²
                {:else}
                  {place ? `${place} · ` : ''}<span class="num">{wallLength(wall)}</span>
                {/if}
              </p>
            {/key}

            <div class="answer">
              <p class="chip" data-tone={verdict.tone}>
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  {#if verdict.tone === 'yes'}
                    <path d="m3 7.3 2.6 2.6L11 4.4" />
                  {:else if verdict.tone === 'wet'}
                    <path d="M7 3.2v4.6M7 10.4v.4" />
                  {:else}
                    <path d="m3.8 3.8 6.4 6.4m0-6.4-6.4 6.4" />
                  {/if}
                </svg>
                {verdict.answer}
              </p>
              {#if !verdict.certain}
                <button class="less" onclick={() => (session.sheet = 'rule')}>{OLDER_NOTE}</button>
              {/if}
            </div>

            {#key down}
              <p class="why">{down ? FOR_REAL : verdict.why}</p>
            {/key}

            <div class="act">
              {#if verdict.canTry}
                <button class="try" class:down onclick={toggle}>
                  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                    <path class="dash" d="M2.5 15.5h2.4m2.6 0h3m2.6 0h2.4" />
                    {#if down}
                      <path d="M9 12.5V3.5m-3.4 3.4L9 3.5l3.4 3.4" />
                    {:else}
                      <path d="M9 2.5v9m-3.4-3.4L9 11.5l3.4-3.4" />
                    {/if}
                  </svg>
                  {down ? 'Put it back' : 'Take it down'}
                </button>
              {:else}
                <p class="stays">
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 7.2h8v6.3H4zM5.8 7.2V5.4a2.2 2.2 0 0 1 4.4 0v1.8" /></svg>
                  {verdict.stays}
                </p>
              {/if}
              <button class="full" onclick={() => (session.sheet = 'rule')}>
                The rule in full
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="m5.5 3.5 3.5 3.5-3.5 3.5" /></svg>
              </button>
            </div>
            <p class="caveat">{CAVEAT}</p>
          </div>
          {/key}
        </article>
      {:else}
        <div class="prompt">
          <p>Tap a wall to see what HDB allows.</p>
          <button class="icon" bind:this={stepper} onclick={() => step(1)} aria-label="Show the walls one by one" title="Step through the walls">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="m7 4 5 5-5 5" /></svg>
          </button>
        </div>
        <ul class="legend" aria-label="Wall colours">
          {#each legend.keys as k (k.tone)}
            <li><span class="key" data-tone={k.tone} aria-hidden="true"></span>{k.label}</li>
          {/each}
          {#if legend.note}<li class="note">{legend.note}</li>{/if}
        </ul>
        <div class="foot">
          {#if downCount}
            <p class="downs">
              <span class="key dashed" aria-hidden="true"></span>
              <span><span class="num">{downCount}</span> {downCount === 1 ? 'wall' : 'walls'} taken down</span>
            </p>
            <button class="back" onclick={() => walls$?.restoreAll()}>Put {downCount === 1 ? 'it' : 'all'} back</button>
          {:else}
            <span></span>
          {/if}
          <button class="full" onclick={() => (session.sheet = 'rule')}>
            Every rule
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="m5.5 3.5 3.5 3.5-3.5 3.5" /></svg>
          </button>
        </div>
      {/if}
    </div>
  </div>
</section>

<style>
  .rules {
    width: 100%;
    border-radius: 22px;
    padding: 0 14px;
    /* Each tone appears in three places here: chip, key and model. One definition. */
    --t-no: var(--no);
    --t-shelter: var(--shelter);
    --t-yes: var(--ok);
    --t-wet: var(--amber);
  }
  [data-tone='no'] {
    --tone: var(--t-no);
    --tone-deep: #c0392f;
  }
  [data-tone='shelter'] {
    --tone: var(--t-shelter);
    --tone-deep: #9c2a2a;
  }
  [data-tone='yes'] {
    --tone: var(--t-yes);
    --tone-deep: #1f7a50;
  }
  [data-tone='wet'] {
    --tone: var(--t-wet);
    --tone-deep: #d99a1e;
  }

  /* Clips while the height eases; 4 px wider than the text each side, so a capital's overhang is never cut. */
  .body {
    overflow: hidden;
    margin: 0 -4px;
    transition: height 420ms var(--ease-out);
  }
  .inner {
    padding: 8px 4px 6px;
  }

  /* ── Nothing chosen ── */
  .prompt {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: -6px -6px 0 0;
  }
  .prompt p {
    font-size: 14px;
    font-weight: 500;
    letter-spacing: -0.005em;
  }

  /* ── A wall ── */
  /* Each wall's title and words rise in; the tools beside the title stay where they are. */
  .said,
  h2 {
    animation: rise-in 380ms var(--ease-out) both;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    height: 34px;
  }
  h2 {
    font-size: 16px;
    font-weight: 600;
    letter-spacing: -0.012em;
    line-height: 1.2;
  }
  .where {
    font-size: 12.5px;
    color: var(--ink-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    animation: fade-in 320ms var(--ease-out) both;
  }
  .where .num {
    font-size: 12px;
  }
  .tools {
    display: flex;
    flex: none;
    margin-right: -10px;
  }
  .icon {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: var(--ink-2);
    transition:
      background-color 180ms,
      color 180ms,
      transform 160ms var(--ease-out);
  }
  .icon:active {
    transform: scale(0.9);
  }
  @media (hover: hover) {
    .icon:hover {
      color: var(--ink);
      background: rgb(var(--ink-rgb) / 0.06);
    }
  }
  .icon path,
  .full path,
  .try path,
  .stays path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .answer {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 8px;
  }
  /* The answer, set like a stamp. White on the deep tones; ink on amber, which is too light for white. */
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 12px 5px 9px;
    border-radius: 999px;
    background: var(--tone-deep);
    color: #fff;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: -0.005em;
    line-height: 1.15;
    animation: stamp 520ms var(--spring) 90ms both;
  }
  .chip[data-tone='wet'] {
    color: #1e1f22;
  }
  .chip svg {
    flex: none;
  }
  .chip path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  @keyframes stamp {
    from {
      opacity: 0;
      transform: scale(1.18) rotate(-3deg);
    }
    40% {
      opacity: 1;
    }
  }
  /* Less certain: a quiet tag beside the stamp, which opens the reason in the sheet. 44 px tall to the finger. */
  .less {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin: -10px 0;
    font-size: 12px;
    color: var(--ink-2);
    text-decoration: underline dotted;
    text-decoration-color: var(--ink-3);
    text-underline-offset: 3px;
  }

  .why {
    margin-top: 7px;
    font-size: 13px;
    line-height: 1.36;
    text-wrap: pretty;
    /* Two lines held, so the panel keeps its height, and the model its place, while a wall goes down. */
    min-height: calc(2 * 1.36em);
    animation: fade-in 320ms var(--ease-out) both;
  }

  /* What can be done: try it, or why it stays; and the rule in full. One row, the same height either way. */
  .act {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-top: 8px;
    min-height: 44px;
  }
  .try {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 44px;
    padding: 0 18px 0 14px;
    border-radius: 999px;
    background: var(--ink);
    color: var(--surface);
    font-size: 14px;
    font-weight: 600;
    letter-spacing: -0.005em;
    white-space: nowrap;
    transition:
      transform 180ms var(--ease-out),
      background-color 220ms;
  }
  .try:active {
    transform: scale(0.965);
  }
  /* Down, it turns to glass: the wall is gone, and bringing it back is the lesser act. */
  .try.down {
    background: rgb(var(--ink-rgb) / 0.08);
    color: var(--ink);
    box-shadow: inset 0 0 0 0.5px var(--line);
  }
  .try .dash {
    stroke-dasharray: none;
    stroke-width: 1.5;
    opacity: 0.75;
  }
  .stays {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 13px;
    font-weight: 500;
    color: var(--ink-2);
  }
  .stays svg {
    flex: none;
  }
  .full {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-height: 44px;
    margin-right: -4px;
    padding: 0 4px;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    color: var(--ink);
  }
  .full svg {
    transition: transform 220ms var(--spring-snappy);
  }
  @media (hover: hover) {
    .full:hover svg {
      transform: translateX(2px);
    }
  }
  .caveat {
    margin-top: 4px;
    font-size: 11.5px;
    line-height: 1.3;
    color: var(--ink-2);
  }

  /* ── The key ── */
  .legend {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 5px 12px;
    margin-top: 2px;
    padding: 9px 0 4px;
    border-top: 0.5px solid var(--line-soft);
    font-size: 12px;
    color: var(--ink-2);
  }
  .legend li {
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
  .legend .note {
    grid-column: 1 / -1;
    white-space: normal;
    font-size: 11.5px;
    line-height: 1.3;
  }
  /* Drawn like a wall in plan: a short thick bar. */
  .key {
    flex: none;
    width: 14px;
    height: 5px;
    border-radius: 1.5px;
    background: var(--tone);
    /* A hairline edge, so the deep shelter red still reads on night glass. */
    box-shadow: 0 0 0 0.5px var(--line);
  }
  /* A wall taken down: its outline, dashed, as on the floor. */
  .key.dashed {
    height: 7px;
    background: none;
    box-shadow: none;
    border: 1.5px dashed var(--ink);
    border-radius: 1px;
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 44px;
    margin-bottom: -6px;
  }
  .downs {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--ink-2);
  }
  .back {
    min-height: 44px;
    margin-right: auto;
    padding: 0 6px;
    font-size: 13px;
    font-weight: 600;
    text-decoration: underline;
    text-decoration-color: var(--line);
    text-underline-offset: 3px;
  }

  @media (min-width: 820px) {
    .rules {
      border-radius: 24px;
      padding: 0 18px;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 6px 14px;
    }
    .legend .note {
      flex-basis: 100%;
    }
    /* Wide, the reason and the line that replaces it are one line each: nothing to hold the height for. */
    .why {
      min-height: 0;
    }
  }
</style>
