<script lang="ts">
  import { fade } from 'svelte/transition';
  import { PROPERTY_SOURCE } from '../../data';
  import type { Viewer } from '../../engine/Viewer';
  import { roomWords } from '../../sg/outlook';
  import { NEAR } from '../../sg/shade';
  import { clock, sunTimes } from '../../sg/solar';
  import { MONTHS, MONTHS_LONG, clockRange, dayWords, joinList, shortName } from '../format';
  import { ms } from '../motion';
  import type { Session } from '../session.svelte';
  import Source from '../Source.svelte';
  import { blockerName, corridorCounted, duration, windowedRooms, yearFindings } from '../sunText';

  /**
   * Sun through the year. One drawing for one room: the months down the
   * side, the hours of the day across, and on each month's row the day's
   * daylight, the stretch of it with direct sun in the room, and the stretch
   * a block round the flat, or the corridor above, keeps out, hatched as on
   * the Sun panel's day strip.
   * Under it, three plain findings (the room's season, what shades it, and
   * when to view the flat) and the two moments the last one names, each of
   * which the model can be sent to. A screen reader gets the year as a table.
   *
   * Everything here is worked out on the device (sg/shade.ts) from the
   * flat's place in its block, the records of the blocks round it, and the
   * corridor of the storey above over windows that open onto the corridor.
   */
  // The model is reached through the session: a moment shown here is the Sun lens's to show.
  let { session }: { session: Session; viewer: Viewer | null } = $props();

  /** The footprints the shade is worked out from: the dataset the block index is built from. */
  const FOOTPRINTS = 'https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view';
  /** When the block's property record, which gives the storeys, was read. */
  const read = $derived.by(() => {
    const f = session.place?.facts;
    return f?.status === 'ok' ? dayWords(f.fetchedAt) : '';
  });
  /** A viewing is this month. */
  const NOW = new Date().getMonth();

  const rooms = $derived(windowedRooms(session.plan, session.shade));
  let picked = $state<string | null>(null);
  const room = $derived(rooms.find((r) => r.id === picked) ?? rooms[0] ?? null);
  const year = $derived(session.year);
  const days = $derived(year.map((d) => d.rooms.find((r) => r.room === room?.id) ?? null));
  const found = $derived(room ? yearFindings(session.plan, session.shade, year, room.id, NOW) : null);
  const daylight = $derived(year.map((d) => sunTimes(d.date)));
  /** What the drawing is worked out from, the corridor above among it where a window opens onto one, and what it leaves out. */
  const method = $derived.by(() => {
    const corridor = corridorCounted(session.shade);
    const from = "Worked out on the 21st of each month from the sun's path over Singapore";
    if (!session.placed) return `${from}, for a typical flat on its own${corridor ? `, with ${corridor}` : ''}. Choose a block to count the blocks round it.`;
    const counted = [`this flat on storey ${session.storey} on the side you chose`, 'the HDB buildings within 150 m in the same postal sector at their recorded heights'];
    if (corridor) counted.push(corridor);
    return `${from}, ${joinList(counted)}. Not counted: trees, buildings that are not HDB's, air-con ledges, and the block's own ledges and fins within ${NEAR} m of the flat, where the typical layout stands in for the real one.`;
  });

  // ── The drawing ──
  /** The hours drawn: half past six in the morning to half past seven at night, all of the daylight here. */
  const X0 = 6 * 60 + 30;
  const X1 = 19 * 60 + 30;
  const GUTTER = 34;
  let width = $state(0);
  const wide = $derived(width >= 480);
  const ROW = $derived(wide ? 18 : 15);
  const BAR = $derived(wide ? 11 : 9);
  const TOP = 4;
  const height = $derived(TOP + 12 * ROW + 22);
  const x = (m: number) => GUTTER + ((Math.min(X1, Math.max(X0, m)) - X0) / (X1 - X0)) * Math.max(1, width - GUTTER - 4);
  const rowY = (i: number) => TOP + i * ROW + (ROW - BAR) / 2;
  const HOURS = Array.from({ length: 13 }, (_, k) => 7 * 60 + k * 60);
  const label = (m: number) => (m === 12 * 60 ? 'noon' : m % 180 === 0 ? `${(m / 60) % 12 || 12} ${m < 720 ? 'am' : 'pm'}` : null);

  const where = $derived.by(() => {
    if (!session.placed || !session.block) return `Typical ${session.template.plan.title}, facing ${session.facing.point}, standing on its own`;
    return `Blk ${session.block.blk}, storey ${session.storey}, facing ${session.facing.point}`;
  });

  /** Sends the Sun lens, and the model, to a moment, and closes the sheet so it can be seen. */
  function show(moment: { month: number; minutes: number }): void {
    session.setMonth(moment.month);
    session.scrub(moment.minutes);
    session.sheet = null;
  }

  /** The row for a month, said in words, for the table a screen reader gets. */
  function said(i: number): { sun: string; lost: string } {
    const d = days[i];
    const sun = d && d.spans.length ? d.spans.map(([a, b]) => clockRange(a, b)).join(', ') + `, ${duration(d.minutes)}` : 'none';
    const lost = d && d.shaded.length ? d.shaded.map((s) => `${blockerName(s.by)}, ${clockRange(s.from, s.to)}`).join('; ') : 'nothing';
    return { sun, lost };
  }
</script>

{#if room && found}
  <p class="where">{where}</p>

  <div class="rooms" role="group" aria-label="Room">
    {#each rooms as r (r.id)}
      <button aria-pressed={r.id === room.id} aria-label={r.name} class:on={r.id === room.id} onclick={() => (picked = r.id)}>{shortName(r.name)}</button>
    {/each}
  </div>

  <figure class="chart" bind:clientWidth={width}>
    {#if width > 0}
      <svg {width} {height} viewBox="0 0 {width} {height}" aria-hidden="true">
        <defs>
          <pattern id="year-hatch" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line class="hatch" x1="0" y1="0" x2="0" y2="3.2" />
          </pattern>
        </defs>
        {#each HOURS as h (h)}
          <line class="hour" class:major={label(h)} x1={x(h)} x2={x(h)} y1={TOP - 2} y2={TOP + 12 * ROW + 2} />
          {#if label(h)}
            <text class="tick" x={x(h)} y={height - 5}>{label(h)}</text>
          {/if}
        {/each}
        {#each MONTHS as m, i (m)}
          <text class="month" class:on={i === session.month} x="0" y={rowY(i) + BAR / 2 + 3.5}>{m}</text>
          <rect class="day" x={x(daylight[i].rise)} y={rowY(i)} width={x(daylight[i].set) - x(daylight[i].rise)} height={BAR} rx={BAR / 2} />
        {/each}
        {#key room.id}
          <g in:fade={{ duration: ms(260) }}>
            {#each days as d, i (i)}
              {#each d?.shaded ?? [] as s (s.from)}
                <rect class="shaded" x={x(s.from)} y={rowY(i)} width={x(s.to) - x(s.from)} height={BAR} />
                <rect x={x(s.from)} y={rowY(i)} width={x(s.to) - x(s.from)} height={BAR} fill="url(#year-hatch)" />
              {/each}
              {#each d?.spans ?? [] as [a, b] (a)}
                <rect class="lit" x={x(a)} y={rowY(i)} width={x(b) - x(a)} height={BAR} rx={BAR / 2} />
              {/each}
            {/each}
          </g>
        {/key}
        <!-- The moment the Sun lens shows. -->
        {#if session.minutes >= X0 && session.minutes <= X1}
          <line class="now" x1={x(session.minutes)} x2={x(session.minutes)} y1={TOP - 3} y2={TOP + 12 * ROW + 3} />
        {/if}
      </svg>
    {/if}
    <table class="visually-hidden">
      <caption>Direct sun in {roomWords(room.name)} on the 21st of each month, and what shades it</caption>
      <thead>
        <tr><th scope="col">Month</th><th scope="col">Direct sun</th><th scope="col">Shaded by</th></tr>
      </thead>
      <tbody>
        {#each MONTHS_LONG as m, i (m)}
          {@const row = said(i)}
          <tr><th scope="row">{m}</th><td>{row.sun}</td><td>{row.lost}</td></tr>
        {/each}
      </tbody>
    </table>
  </figure>

  <ul class="findings">
    <li><span class="key lit-key" aria-hidden="true"></span>{found.season}</li>
    <li><span class="key shade-key" aria-hidden="true"></span>{found.shade}</li>
    <li class="viewing">{found.viewing}</li>
  </ul>

  {#if found.worst || found.calm}
    <div class="show">
      {#if found.worst}
        <button class="moment" onclick={() => show(found.worst!)}>
          <span class="what">Worst sun</span>
          <span class="num">{found.worst.month === NOW ? '' : `21 ${MONTHS[found.worst.month]} · `}{clock(found.worst.minutes)}</span>
        </button>
      {/if}
      {#if found.calm}
        <button class="moment" onclick={() => show(found.calm!)}>
          <span class="what">Best light</span>
          <span class="num">{clock(found.calm.minutes)}</span>
        </button>
      {/if}
    </div>
  {/if}

  <p class="method">{method}</p>
  {#if session.placed}
    <Source by="HDB" via="data.gov.sg" href={FOOTPRINTS} note="footprints, HDB Existing Building" />
    <Source by="HDB" via="data.gov.sg" href={PROPERTY_SOURCE.url} asOf={read ? `read ${read}` : undefined} note="storeys, {PROPERTY_SOURCE.name}" />
  {/if}
{:else}
  <p class="where">This layout has no windows to the outside, so no direct sun comes in.</p>
{/if}

<style>
  .where {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--ink-2);
  }

  /* ── Which room ── */
  .rooms {
    display: flex;
    gap: 6px;
    margin: 0 -20px 14px;
    padding: 0 20px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .rooms::-webkit-scrollbar {
    display: none;
  }
  .rooms button {
    flex: none;
    height: 44px;
    padding: 0 16px;
    border-radius: 999px;
    font: 600 13px/1 var(--font-ui);
    color: var(--ink-2);
    box-shadow: inset 0 0 0 1px var(--line);
    transition:
      background-color 220ms,
      color 220ms,
      transform 200ms var(--ease-out);
  }
  .rooms button:active {
    transform: scale(0.96);
  }
  .rooms button.on {
    background: var(--ink);
    color: var(--surface);
    box-shadow: none;
  }
  @media (hover: hover) {
    .rooms button:not(.on):hover {
      color: var(--ink);
    }
  }

  /* ── The drawing ── */
  .chart {
    margin: 0;
  }
  svg {
    display: block;
    overflow: visible;
  }
  .hour {
    stroke: var(--line-soft);
    stroke-width: 1;
  }
  .hour.major {
    stroke: var(--line);
  }
  .tick {
    font: 500 10px/1 var(--font-mono);
    fill: var(--ink-2);
    text-anchor: middle;
  }
  .month {
    font: 500 10.5px/1 var(--font-mono);
    fill: var(--ink-2);
  }
  .month.on {
    fill: var(--ink);
    font-weight: 600;
  }
  .day {
    fill: rgb(var(--ink-rgb) / 0.055);
  }
  .lit {
    fill: var(--sun);
  }
  .shaded {
    fill: rgb(var(--ink-rgb) / 0.07);
  }
  .hatch {
    stroke: rgb(var(--ink-rgb) / 0.62);
    stroke-width: 1.1;
  }
  .now {
    stroke: var(--ink);
    stroke-width: 1;
    stroke-dasharray: 2 3;
    opacity: 0.55;
  }

  /* ── What it comes to ── */
  .findings {
    margin-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .findings li {
    position: relative;
    padding-left: 22px;
    font-size: 14px;
    line-height: 1.4;
    text-wrap: pretty;
  }
  .findings .viewing {
    padding-left: 0;
    padding-top: 12px;
    border-top: 0.5px solid var(--line-soft);
  }
  .key {
    position: absolute;
    left: 0;
    top: 0.42em;
    width: 14px;
    height: 7px;
    border-radius: 3.5px;
  }
  .lit-key {
    background: var(--sun);
  }
  .shade-key {
    border-radius: 0;
    background: repeating-linear-gradient(-45deg, rgb(var(--ink-rgb) / 0.62) 0 1.1px, rgb(var(--ink-rgb) / 0.07) 1.1px 2.3px);
  }

  .show {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }
  .moment {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    min-height: 52px;
    padding: 0 14px;
    border-radius: 16px;
    text-align: left;
    box-shadow: inset 0 0 0 1px var(--line);
    transition:
      background-color 200ms,
      transform 200ms var(--ease-out);
  }
  .moment:active {
    transform: scale(0.97);
  }
  @media (hover: hover) {
    .moment:hover {
      background: rgb(var(--ink-rgb) / 0.05);
    }
  }
  .moment .what {
    font: var(--sheet-label);
    letter-spacing: var(--sheet-label-track);
    text-transform: uppercase;
    color: var(--ink-2);
  }
  .moment .num {
    font-size: 15px;
    font-weight: 500;
  }

  .method {
    margin-top: 16px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--ink-2);
    text-wrap: pretty;
  }
</style>
