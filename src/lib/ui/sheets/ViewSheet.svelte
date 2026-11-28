<script lang="ts">
  import { fade } from 'svelte/transition';
  import { loadBlockIndexInfo, PROPERTY_SOURCE } from '../../data';
  import type { Viewer } from '../../engine/Viewer';
  import {
    EYE,
    FAN,
    REACH,
    bearingOf,
    bearingWords,
    corridorWindows,
    doorFacing,
    findingsOf,
    roomFacings,
    roomOutlook,
    roomWords,
    unbroken,
    type WindowOutlook
  } from '../../sg/outlook';
  import { NEAR } from '../../sg/shade';
  import { shortName } from '../format';
  import { ms } from '../motion';
  import type { Session } from '../session.svelte';
  import Source from '../Source.svelte';

  /**
   * View and facing. What each window looks at from this storey, and which
   * way each faces, for the rooms a person looks out of.
   *
   * The drawing is the window's view from above at true scale: the window at
   * the foot, straight out up the page, the footprints round it as HDB
   * surveyed them, and the ground the eye reaches along level lines of sight
   * 30° either side, stopping at the walls that rise above eye level and
   * running on over the roofs that do not. Rings mark 50, 100 and 150 m,
   * where what Blk has ends. Under it, the plain findings (sg/outlook.ts),
   * then every room's facing and the main door's, both ways.
   *
   * The typical flat stands in no block: this says so, and gives only what
   * its layout knows, its windows on the corridor and its facing as turned.
   */
  let { session }: { session: Session; viewer: Viewer | null } = $props();

  /** The footprints the outlook is worked out from: the dataset the block index is built from. */
  const FOOTPRINTS = 'https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view';

  // The dates under the sources: when Blk's copy of the footprints was made, and when the block's storeys were read.
  let built = $state<string | null>(null);
  $effect(() => {
    const ctl = new AbortController();
    void loadBlockIndexInfo(ctl.signal).then((r) => {
      if (r.status === 'ok') built = r.data.built;
    });
    return () => ctl.abort();
  });
  const day = (t: string | number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const storeysRead = $derived(session.place?.facts.status === 'ok' ? day(session.place.facts.fetchedAt) : null);

  const plan = $derived(session.plan);
  const view = $derived(session.outlook);
  const facings = $derived(roomFacings(plan, session.bearing));
  const door = $derived(doorFacing(plan, session.bearing));
  /** Rooms a person looks out of, with a window: living room first. */
  const rooms = $derived(facings.map((f) => plan.rooms.find((r) => r.id === f.room)!).filter((r) => !!r && (!view || roomOutlook(view, plan, r.id))));
  let picked = $state<string | null>(null);
  const room = $derived(rooms.find((r) => r.id === picked) ?? rooms[0] ?? null);
  const win: WindowOutlook | null = $derived(view && room ? roomOutlook(view, plan, room.id) : null);
  const found = $derived(win && view ? findingsOf(win, plan, view) : null);
  const corridor = $derived(corridorWindows(plan));
  /** For the typical flat: what its layout says about the corridor, room by room. */
  const corridorRooms = $derived([...new Set(corridor.map((id) => plan.openings.find((o) => o.id === id)?.room).filter((r): r is string => !!r))]);

  const where = $derived.by(() => {
    if (!view || !session.block) return `Typical ${session.template.plan.title}, standing on its own`;
    return `Blk ${session.block.blk}, storey ${session.storey}, eye level ${(view.floor + EYE).toFixed(1)} m above the ground`;
  });

  // ── The drawing ──
  let width = $state(0);
  const H = $derived(Math.round(Math.min(300, Math.max(220, width * 0.7))));
  /** Pixels per metre: the 150 m of the view, and a little behind the window, fill the height. */
  const scale = $derived((H - 30) / (REACH + 12));
  const cx = $derived(width / 2);
  const base = $derived(H - 18);

  /** A ground point, metres east and north of the block's centroid, on the drawing: the window at the foot, straight out up the page. */
  function toDrawing(e: number, n: number, w: WindowOutlook): [number, number] {
    const b = (w.bearing * Math.PI) / 180;
    const de = e - w.at[0];
    const dn = n - w.at[1];
    const ahead = de * Math.sin(b) + dn * Math.cos(b);
    const right = de * Math.cos(b) - dn * Math.sin(b);
    return [cx + right * scale, base - ahead * scale];
  }
  /** A point at `t` metres along a line `off` degrees off straight out. */
  function along(off: number, t: number): [number, number] {
    const a = (off * Math.PI) / 180;
    return [cx + Math.sin(a) * t * scale, base - Math.cos(a) * t * scale];
  }
  const pt = (p: [number, number]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;

  /** The ground the eye reaches: out along each line to what stops it, to REACH where nothing does, a step where it runs back into the block. */
  const reach = $derived(
    win ? `M${pt(along(0, 0))} ` + win.lines.map((l) => `L${pt(along(l.off, l.inside ? NEAR : l.stop ? l.stop.at : REACH))}`).join(' ') + ' Z' : ''
  );
  const ring = (r: number) => `M${pt(along(-FAN, r))} A${(r * scale).toFixed(1)},${(r * scale).toFixed(1)} 0 0 1 ${pt(along(FAN, r))}`;

  /** The buildings round the flat, as drawn: their footprints, and whether they rise above eye level here. */
  const shapes = $derived.by(() => {
    if (!win || !view) return [];
    const seen = new Set(win.seen.map((s) => s.b.postal));
    const over = new Set(win.lines.flatMap((l) => l.over.map((m) => m.b.postal)));
    return session.shade.obstacles.map((ob) => {
      const d = ob.parts
        .map((p) =>
          [p.outer, ...p.holes]
            .map((ring) => 'M' + ring.map(([e, n]) => pt(toDrawing(e, n, win))).join(' L') + ' Z')
            .join(' ')
        )
        .join(' ');
      // Its label at the middle of its largest part, if that is on the drawing.
      const outer = ob.parts[0].outer;
      const [lx, ly] = toDrawing(outer.reduce((t, q) => t + q[0], 0) / outer.length, outer.reduce((t, q) => t + q[1], 0) / outer.length, win);
      const above = ob.b.top > win.eye;
      const named = ob.b.own || seen.has(ob.b.postal) || over.has(ob.b.postal);
      return { key: ob.b.postal, d, own: ob.b.own, above, front: win.ahead.stop?.b.postal === ob.b.postal, label: ob.b.blk, lx, ly, named };
    });
  });
  const labels = $derived(shapes.filter((s) => s.named && s.lx > 16 && s.lx < width - 16 && s.ly > 14 && s.ly < base - 6));
  /** Where straight out ends, and the distance written beside it. */
  const end = $derived(win ? (win.ahead.inside ? NEAR : win.ahead.stop ? win.ahead.stop.at : REACH) : 0);
  /** North on the drawing. */
  const north = $derived(win ? -win.bearing : 0);

  // ── Facing, in rows ──
  const nameOf = (id: string) => plan.rooms.find((r) => r.id === id)?.name ?? id;
  const roomName = (name: string) => (/^living$/i.test(name) ? 'Living room' : name);
</script>

<p class="where">{where}</p>

{#if view && room && win && found}
  {#if rooms.length > 1}
    <div class="rooms" role="group" aria-label="Room">
      {#each rooms as r (r.id)}
        <button aria-pressed={r.id === room.id} aria-label={roomName(r.name)} class:on={r.id === room.id} onclick={() => (picked = r.id)}
          >{shortName(roomName(r.name))}</button
        >
      {/each}
    </div>
  {/if}

  <figure class="plot" bind:clientWidth={width}>
    {#if width > 0}
      <svg {width} height={H} viewBox="0 0 {width} {H}" role="img" aria-label="{roomName(room.name)}: {found.ahead}">
        {#key `${win.id}:${view.storey}`}
          <g in:fade={{ duration: ms(320) }}>
            <!-- The ground the eye reaches, under the buildings that stop it; it opens out of the window. -->
            <path class="reach" d={reach} style:transform-origin="{cx}px {base}px" />
            {#each shapes as s (s.key)}
              <path class="shape" class:own={s.own} class:above={s.above && !s.own} class:front={s.front} d={s.d} fill-rule="evenodd" />
            {/each}
            {#each [50, 100, 150] as r (r)}
              <path class="ring" class:edge={r === REACH} d={ring(r)} />
              <text class="dist" x={along(FAN, r)[0] + 5} y={along(FAN, r)[1] + 3}>{r} m</text>
            {/each}
            <!-- Straight out, to what it meets. -->
            <line class="ahead" x1={cx} y1={base} x2={along(0, end)[0]} y2={along(0, end)[1]} />
            {#if win.ahead.stop}
              <circle class="meet" cx={along(0, end)[0]} cy={along(0, end)[1]} r="2.6" />
            {/if}
            {#each labels as l (l.key)}
              <text class="blk" class:low={!l.own && !shapes.find((s) => s.key === l.key)?.above} x={l.lx} y={l.ly + 4}>{l.label}</text>
            {/each}
          </g>
        {/key}
        <!-- The window, and which way it looks. -->
        <line class="window" x1={cx - 7} y1={base} x2={cx + 7} y2={base} />
        <text class="bearing" x={cx} y="12">{bearingWords(bearingOf(win.bearing))}</text>
        <g class="north" transform="translate(18 22) rotate({north})">
          <path d="M0 -9 L3.6 4 L0 1.8 L-3.6 4 Z" />
          <text y="-12">N</text>
        </g>
      </svg>
    {/if}
  </figure>
  <div class="key" aria-hidden="true">
    <span><i class="sw reach-sw"></i>What the eye reaches</span>
    <span><i class="sw above-sw"></i>Above eye level</span>
    <span><i class="sw low-sw"></i>Looked over</span>
  </div>

  <dl class="found">
    <div>
      <dt>In front</dt>
      <dd>{unbroken(found.ahead)}</dd>
    </div>
    {#if found.spread}
      <div>
        <dt>The view</dt>
        <dd>{unbroken(found.spread)}</dd>
      </div>
    {/if}
    {#if found.privacy}
      <div>
        <dt>Privacy</dt>
        <dd>{unbroken(found.privacy)}</dd>
      </div>
    {/if}
    {#if found.corridor}
      <div>
        <dt>Corridor</dt>
        <dd>{unbroken(found.corridor)}</dd>
      </div>
    {/if}
  </dl>
{:else if !view}
  <p class="alone">
    A typical flat stands in no block, so there is nothing round it to look at and no true facing: it faces the way it is turned. Choose a block and the
    side the living room faces, and this shows what each window looks at from that storey.
  </p>
  {#if corridorRooms.length}
    <dl class="found">
      <div>
        <dt>Corridor</dt>
        <dd>
          In this layout, {corridorRooms.map((r) => roomWords(nameOf(r))).join(' and ')}
          {corridorRooms.length > 1 ? 'have windows' : 'has a window'} onto the common corridor.
        </dd>
      </div>
    </dl>
  {/if}
{:else}
  <p class="alone">This layout has no windows to look out of.</p>
{/if}

{#if facings.length || door}
  <section class="facing" aria-labelledby="facing-title">
    <h3 id="facing-title">Facing</h3>
    <ul>
      {#each facings as f (f.room)}
        <li>
          <span class="who">{roomName(nameOf(f.room))}</span>
          <span class="deg">
            {#each f.faces as b, i (b.deg)}{#if i}{', '}{/if}{b.point} <span class="num">{b.deg}°</span>{/each}
          </span>
        </li>
      {/each}
      {#if door}
        <li class="door">
          <span class="who">Main door</span>
          <span class="deg"
            >{door.out.point} <span class="num">{door.out.deg}°</span> walking out<span class="sep">{' · '}</span>{door.in.point}
            <span class="num">{door.in.deg}°</span> walking in</span
          >
        </li>
      {/if}
    </ul>
    <p class="note">
      {#if view}
        Bearings from true north, as the flat stands on the side you chose. The main door is given both ways, since both are used: the way you face walking
        out of it, and walking in.
      {:else}
        As the typical flat is turned now, which is not a true facing. The main door is given both ways: the way you face walking out of it, and walking in.
      {/if}
    </p>
  </section>
{/if}

{#if view}
  <p class="method">
    Worked out on this device along level lines of sight from eye level, {EYE} m above the floor of storey {view.storey}, {FAN}° either side of straight out,
    against the HDB buildings within {REACH} m at their recorded heights. Not counted: trees, buildings that are not HDB's, HDB blocks still being built,
    and blocks across the postal sector boundary. A typical layout stands in for the real flat, so its windows may sit a little differently.
  </p>
  <Source by="HDB" via="data.gov.sg" href={FOOTPRINTS} asOf={built ? `Blk’s copy ${day(built)}` : undefined} note="footprints, HDB Existing Building" />
  <Source by="HDB" via="data.gov.sg" href={PROPERTY_SOURCE.url} asOf={storeysRead ? `read ${storeysRead}` : undefined} note="storeys, {PROPERTY_SOURCE.name}" />
{/if}

<style>
  .where {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--ink-2);
  }
  .alone {
    font-size: 14px;
    line-height: 1.45;
    text-wrap: pretty;
  }

  /* ── Which room ── */
  .rooms {
    display: flex;
    gap: 6px;
    margin: 0 -20px 12px;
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
  .plot {
    margin: 0;
  }
  svg {
    display: block;
    overflow: hidden;
  }
  .reach {
    fill: rgb(var(--ink-rgb) / 0.07);
    stroke: rgb(var(--ink-rgb) / 0.22);
    stroke-width: 0.75;
    stroke-linejoin: round;
    /* The lines of sight come out of the window: the fan opens from there each time a room is drawn. */
    animation: open-out 640ms var(--spring-snappy) both;
  }
  @keyframes open-out {
    from {
      transform: scale(0.08);
      opacity: 0;
    }
  }
  .shape {
    fill: none;
    stroke: var(--ink-3);
    stroke-width: 0.75;
    stroke-dasharray: 2 2.5;
  }
  .shape.own {
    fill: rgb(var(--ink-rgb) / 0.1);
    stroke: var(--ink-3);
    stroke-dasharray: none;
  }
  .shape.above {
    fill: rgb(var(--ink-rgb) / 0.2);
    stroke: rgb(var(--ink-rgb) / 0.7);
    stroke-dasharray: none;
  }
  .shape.front {
    fill: rgb(var(--ink-rgb) / 0.34);
    stroke: var(--ink);
  }
  .ring {
    fill: none;
    stroke: var(--line);
    stroke-width: 0.75;
    stroke-dasharray: 1 3;
  }
  .ring.edge {
    stroke: var(--ink-3);
    stroke-dasharray: 3 3;
  }
  .dist {
    font: 500 9.5px/1 var(--font-mono);
    fill: var(--ink-2);
  }
  .ahead {
    stroke: var(--ink);
    stroke-width: 1;
    stroke-dasharray: 3 2.5;
  }
  .meet {
    fill: var(--ink);
  }
  .window {
    stroke: var(--ink);
    stroke-width: 3;
    stroke-linecap: round;
  }
  .blk {
    font: 700 12px/1 var(--font-mark);
    letter-spacing: 0.02em;
    text-anchor: middle;
    fill: var(--ink);
    paint-order: stroke;
    stroke: rgb(var(--surface-rgb) / 0.85);
    stroke-width: 3px;
    stroke-linejoin: round;
  }
  .blk.low {
    fill: var(--ink-2);
  }
  .bearing {
    font: 500 10.5px/1 var(--font-mono);
    text-anchor: middle;
    fill: var(--ink-2);
  }
  .north path {
    fill: var(--ink);
  }
  .north text {
    font: 700 10px/1 var(--font-mark);
    text-anchor: middle;
    fill: var(--ink);
  }

  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    margin-top: 8px;
    font-size: 11.5px;
    color: var(--ink-2);
  }
  .key span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .sw {
    width: 14px;
    height: 8px;
    border-radius: 2px;
  }
  .reach-sw {
    background: rgb(var(--ink-rgb) / 0.07);
    box-shadow: inset 0 0 0 0.75px rgb(var(--ink-rgb) / 0.22);
  }
  .above-sw {
    background: rgb(var(--ink-rgb) / 0.2);
    box-shadow: inset 0 0 0 0.75px rgb(var(--ink-rgb) / 0.7);
  }
  .low-sw {
    border: 0.75px dashed var(--ink-3);
  }

  /* ── What it comes to ── */
  .found {
    margin: 16px 0 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .found div {
    display: grid;
    grid-template-columns: 76px minmax(0, 1fr);
    column-gap: 12px;
    align-items: baseline;
  }
  dt {
    font: var(--sheet-label);
    letter-spacing: var(--sheet-label-track);
    text-transform: uppercase;
    color: var(--ink-2);
  }
  dd {
    margin: 0;
    font-size: 14px;
    line-height: 1.4;
    text-wrap: pretty;
  }

  /* ── Facing ── */
  .facing {
    margin-top: 18px;
    padding-top: 14px;
    border-top: 0.5px solid var(--line-soft);
  }
  h3 {
    margin: 0 0 6px;
    font: var(--sheet-head);
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }
  .facing ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .facing li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 7px 0;
    border-bottom: 0.5px solid var(--line-soft);
    font-size: 14px;
  }
  .facing li:last-child {
    border-bottom: none;
  }
  .who {
    color: var(--ink);
  }
  .deg {
    text-align: right;
    color: var(--ink);
  }
  .deg .num {
    font-size: 13px;
  }
  .door .deg {
    font-size: 13px;
  }
  .sep {
    color: var(--ink-3);
  }
  .note {
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--ink-2);
    text-wrap: pretty;
  }

  .method {
    margin-top: 16px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--ink-2);
    text-wrap: pretty;
  }
</style>
