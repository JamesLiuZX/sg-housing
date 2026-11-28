<script lang="ts">
  import { untrack } from 'svelte';
  import { slide } from 'svelte/transition';
  import {
    bearingWords,
    carParkWords,
    CENTRE_REACH,
    dengueAt,
    DENGUE_REACH,
    distanceWords,
    levelWords,
    LIVE_SOURCES,
    lotsNow,
    PLANNED_REACH,
    sgClock,
    sgDay,
    type AroundSource,
    type CarPark,
    type Centre,
    type LineToCome,
    type Place
  } from '../../data';
  import type { Viewer } from '../../engine/Viewer';
  import { ms } from '../motion';
  import { nearby } from '../nearby.svelte';
  import { roadName } from '../place';
  import type { Session } from '../session.svelte';
  import Source from '../Source.svelte';

  /**
   * Nearby: what a family here asks about a block, in four groups, each short,
   * each with a way to see the rest. Getting around: the stations, a station
   * still to be built when one is within 1 km, and HDB's car parks with the
   * lots free right now. Children: primary schools by the bands Primary 1
   * registration uses, and the child care centres and kindergartens a short
   * walk away. Daily: hawker centres and markets, parks. Good to know: what
   * NEA's dengue clusters say of the block today.
   *
   * Every figure has its source under it. What is read live (free lots, the
   * clusters) is read only while the sheet is open and says when it was read;
   * what cannot be read says so. A planned station is always called planned.
   * Opening the sheet stands the nearest places on the map; the switch at the
   * top takes them off again.
   */
  let { session }: { session: Session; viewer: Viewer | null } = $props();

  /** MOE on how home-school distance decides priority for Primary 1: the bands within 1 km, 1 to 2 km and beyond. */
  const MOE_DISTANCE = 'https://www.moe.gov.sg/primary/p1-registration/distance';
  /** OneMap's School Query, which MOE names as where a home's distance category is checked (moe.gov.sg, P1 registration, home address). */
  const SCHOOL_QUERY = 'https://www.onemap.gov.sg/school';
  /** How many of each list show before "more". */
  const FEW = 3;
  const COUNTS: Record<number, string> = { 3: 'three', 4: 'four', 5: 'five', 6: 'six' };

  const block = $derived(session.block);
  const hit = $derived(session.place?.hit ?? null);
  // Opening Nearby stands the places on the map, for this block.
  $effect(() => {
    const b = block;
    if (b) untrack(() => nearby.show(b));
  });
  // The live parts, while the sheet is open.
  $effect(() => untrack(() => nearby.watch()));

  const around = $derived(nearby.around);
  const mine = $derived(around.status !== 'idle' && around.postal === block?.postal);
  const near = $derived(mine && around.status === 'ok' ? around.near : null);
  const file = $derived(mine && around.status === 'ok' ? around.file : null);
  const gate = $derived(!!near && [...near.schoolsNear, ...near.schoolsFar].some((s) => s.gate));

  /** How many centres are within a five-minute walk; with none, the sheet shows the nearest and says so. */
  const centresInReach = $derived(near ? near.centres.filter((c) => c.distance <= CENTRE_REACH).length : 0);

  const lots = $derived(nearby.lots);
  const dengue = $derived(nearby.dengue);
  const here = $derived(dengue.status === 'ok' && block ? dengueAt(dengue.data, block) : null);

  /** Which lists show everything. */
  let all = $state<Record<string, boolean>>({});
  const some = <T,>(id: string, list: T[], n = FEW): T[] => (all[id] ? list : list.slice(0, n));
  /** The car parks shown, and HDB's parking rules when every one of them has the same: said once, under them. */
  const parks = $derived(near ? some('carparks', near.carparks) : []);
  const sameRules = $derived.by(() => {
    const rules = parks.map((c) => carParkWords(c).when);
    return rules.length > 1 && rules.every((r) => r === rules[0]) ? rules[0] : null;
  });

  const when = (s: AroundSource) =>
    s.updated ? new Date(`${s.updated}T00:00:00+08:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' }) : '';
  const name = (p: Place) => (p.kind === 'mrt' ? `${p.name} MRT` : p.kind === 'lrt' ? `${p.name} LRT` : p.name);
  /** LTA's words for when, as a clause: "LTA expects 2030", "LTA: opening date to be advised". */
  const expects = (w: string) => (/^(\d{4}|early|mid|late)\b/i.test(w) ? `LTA expects ${w}` : `LTA: ${w}`);
  const lineNames = (ls: LineToCome[]) => ls.map((l) => l.name).join(' and ');
  /** The lines the sheet names, once each, for their sources. */
  const linesShown = $derived.by(() => {
    if (!near) return [];
    const seen = new Map<string, LineToCome>();
    for (const p of [...near.stations, ...near.planned]) for (const l of p.lines ?? []) if (!seen.has(l.name)) seen.set(l.name, l);
    return [...seen.values()];
  });
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  /** When something was read or reported, always with its date: "28 Nov 2026, 11:11 pm". */
  const readAt = (t: number) => `${sgDay(t)}, ${sgClock(t)}`;
</script>

{#snippet more(id: string, total: number, n: number = FEW)}
  {#if total > n}
    <button class="more" aria-expanded={!!all[id]} onclick={() => (all = { ...all, [id]: !all[id] })}>
      {all[id] ? 'Show fewer' : `Show ${total - n} more`}
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.6 5 6.6l3-3" /></svg>
    </button>
  {/if}
{/snippet}

{#snippet row(p: Place, meta: string)}
  <li transition:slide={{ duration: ms(220) }}>
    <span class="name">{name(p)}</span>
    <span class="dist num">{distanceWords(p.distance)}</span>
    <span class="meta">{meta}</span>
  </li>
{/snippet}

{#snippet lots_line(c: CarPark)}
  {#if lots.status === 'ok'}
    {@const now = lotsNow(lots.data, c.code, lots.at)}
    {#if now.state === 'fresh'}
      <span class="live" class:full={now.lots.free === 0}>
        <span class="num">{now.lots.free}</span> of <span class="num">{now.lots.total}</span> lots free<span class="at num">{' · '}{sgClock(now.at)}</span>
      </span>
    {:else if now.state === 'stale'}
      <span class="live quiet">No current count: its last report was {readAt(now.at)}</span>
    {:else}
      <span class="live quiet">Not in HDB’s live count</span>
    {/if}
  {:else if lots.status === 'loading' || lots.status === 'idle'}
    <span class="live quiet">Reading HDB’s live count</span>
  {/if}
{/snippet}

<div class="nearby">
  <div class="head">
    {#if hit}<p class="where">Blk {hit.blk} {roadName(hit.road)}</p>{/if}
    <button class="onmap" class:on={nearby.pins} aria-pressed={nearby.pins} onclick={() => (nearby.pins = !nearby.pins)}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path class="pin" d="M9 16s-5-4.6-5-8.4a5 5 0 0 1 10 0C14 11.4 9 16 9 16Z" />
        <circle cx="9" cy="7.6" r="1.7" />
        <path class="off" d="M2.6 15.4 15.4 2.6" />
      </svg>
      On the map
    </button>
  </div>

  {#if !block}
    <p class="said">Choose a block to see what is round it.</p>
  {:else if !mine || around.status === 'loading'}
    <p class="said quiet">Measuring from the block.</p>
  {:else if around.status === 'unavailable'}
    <p class="said">The list of places did not load, so nothing round the block can be shown.</p>
    <button class="again" onclick={() => block && nearby.want(block)}>Try again</button>
  {:else if near && file}
    <!-- ── Getting around ── -->
    <section class="group" style="--i: 0">
      <h3>Getting around</h3>
      <ul class="places">
        {#each near.stations as p (`${p.kind}:${p.name}`)}
          <li>
            <span class="name">{name(p)}</span>
            <span class="dist num">{distanceWords(p.distance)}</span>
            <span class="meta">{bearingWords(p.bearing)}{#if p.exit}{` · exit ${p.exit}`}{/if}</span>
            {#if p.lines}
              <span class="coming">{lineNames(p.lines)} to stop here · {expects(p.lines[0].when)}</span>
            {/if}
          </li>
        {/each}
        {#each near.planned as p (p.name)}
          <li class="planned">
            <span class="name"><span class="tag">Planned</span>{p.name}</span>
            <span class="dist num">{distanceWords(p.distance)}</span>
            <span class="meta">{bearingWords(p.bearing)} · {lineNames(p.lines ?? [])} · not open yet, {expects(p.lines?.[0]?.when ?? '')}</span>
          </li>
        {/each}
      </ul>
      {#if !near.planned.length}
        <p class="none">No station is planned within {PLANNED_REACH / 1000} km in URA’s Master Plan.</p>
      {/if}
      <Source by="LTA" via="data.gov.sg" href={file.sources.mrt.url} asOf={when(file.sources.mrt)} note="stations open, by their exits" />
      <Source by="URA" via="data.gov.sg" href={file.sources.rail.url} asOf={when(file.sources.rail)} note="Master Plan 2025 as amended: stations not yet open" />
      {#each linesShown as l (l.name)}
        <Source by="LTA" href={l.url} asOf="read {sgDay(Date.parse(`${l.read}T12:00:00+08:00`))}" note="{l.name}: when it opens" />
      {/each}

      <p class="band">HDB car parks</p>
      <ul class="places">
        {#each parks as c (c.code)}
          {@const words = carParkWords(c)}
          <li class="carpark" transition:slide={{ duration: ms(220) }}>
            <span class="name">{c.address}{#if c.atBlock}<span class="tag soft">This block</span>{/if}</span>
            <span class="dist num">{distanceWords(c.distance)}</span>
            {@render lots_line(c)}
            <span class="meta">{bearingWords(c.bearing)} · {words.what}</span>
            {#if !sameRules}<span class="meta">{words.when}</span>{/if}
          </li>
        {/each}
      </ul>
      {#if sameRules}
        <p class="rules">{parks.length === 2 ? 'Both' : `All ${COUNTS[parks.length] ?? parks.length}`}: {sameRules.charAt(0).toLowerCase()}{sameRules.slice(1)}.</p>
      {/if}
      {@render more('carparks', near.carparks.length)}
      {#if lots.status === 'unavailable'}
        <p class="none">
          HDB’s live count of free lots could not be read just now.
          <button class="inline" onclick={() => nearby.retryLive()}>Try again</button>
        </p>
      {/if}
      <Source by="HDB" via="data.gov.sg" href={file.sources.carpark.url} asOf={when(file.sources.carpark)} note="car parks and their parking" />
      {#if lots.status === 'ok'}
        <Source by="HDB" via="data.gov.sg" href={LIVE_SOURCES.carpark.url} asOf="read {readAt(lots.at)}" note="free lots, each at the time its car park reported" />
      {/if}
    </section>

    <!-- ── Children ── -->
    <section class="group" style="--i: 1">
      <h3>Children</h3>
      <p class="band">Primary schools within 1 km</p>
      {#if near.schoolsNear.length}
        <ul class="places">
          {#each some('near', near.schoolsNear, 4) as p (p.name)}
            {@render row(p, `${bearingWords(p.bearing)}${p.gate ? ' · placed by its school zone' : ''}`)}
          {/each}
        </ul>
        {@render more('near', near.schoolsNear.length, 4)}
      {:else}<p class="none">None.</p>{/if}
      <p class="band">1 to 2 km</p>
      {#if near.schoolsFar.length}
        {#if all.far}
          <ul class="places">
            {#each near.schoolsFar as p (p.name)}
              {@render row(p, `${bearingWords(p.bearing)}${p.gate ? ' · placed by its school zone' : ''}`)}
            {/each}
          </ul>
        {/if}
        <button class="more" aria-expanded={!!all.far} onclick={() => (all = { ...all, far: !all.far })}>
          {all.far ? 'Show fewer' : `Show ${plural(near.schoolsFar.length, 'school')}`}
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.6 5 6.6l3-3" /></svg>
        </button>
      {:else}<p class="none">None.</p>{/if}
      <p class="note">
        These are straight lines from the middle of the block. For Primary 1 registration MOE measures from the school’s boundary to the block, and
        the distance category it gives a home is the one that counts.
        <a href={MOE_DISTANCE} target="_blank" rel="noopener noreferrer">MOE's distance bands</a>{' · '}<a href={SCHOOL_QUERY} target="_blank" rel="noopener noreferrer"
          >Check this block on OneMap's School Query</a
        >
      </p>
      <Source by="MOE" via="data.gov.sg" href={file.sources.school[0].url} asOf={when(file.sources.school[0])} note="the schools" />
      <Source by="MSF" via="data.gov.sg" href={file.sources.school[1].url} asOf={when(file.sources.school[1])} note="where they are: the student care centre in each" />
      {#if gate}
        <Source by="LTA" via="data.gov.sg" href={file.sources.school[2].url} asOf={when(file.sources.school[2])} note="school zones, drawn in 2016" />
      {/if}

      <p class="band">Child care and kindergartens within {distanceWords(CENTRE_REACH)}, about five minutes’ walk</p>
      {#if !centresInReach}
        <p class="none">None within {distanceWords(CENTRE_REACH)}. The nearest:</p>
      {/if}
      <ul class="places">
        {#each some('centres', near.centres) as c (`${c.name}:${c.lat}`)}
          {@render row(c, [bearingWords(c.bearing), c.kindergarten ? 'kindergarten' : 'child care', levelWords(c.levels), c.where].filter(Boolean).join(' · '))}
        {/each}
      </ul>
      {@render more('centres', near.centres.length)}
      <Source by="ECDA" via="data.gov.sg" href={file.sources.centre[0].url} asOf={when(file.sources.centre[0])} note="the centres and the levels each takes this month" />
      {#if near.centres.some((c: Centre) => c.placed === 1)}
        <Source by="ECDA" via="data.gov.sg" href={file.sources.centre[1].url} asOf="Dec 2021" note="where centres outside HDB blocks are" />
      {/if}
    </section>

    <!-- ── Daily ── -->
    <section class="group" style="--i: 2">
      <h3>Daily</h3>
      <p class="band">Hawker centres and markets</p>
      <ul class="places">
        {#each some('food', near.food) as p (p.name)}
          {@render row(p, `${bearingWords(p.bearing)}${p.building ? ' · being built' : ''}`)}
        {/each}
      </ul>
      {@render more('food', near.food.length)}
      <Source by="NEA" via="data.gov.sg" href={file.sources.food.url} asOf={when(file.sources.food)} />
      <p class="band">Parks</p>
      <ul class="places">
        {#each some('parks', near.parks) as p (p.name)}
          {@render row(p, bearingWords(p.bearing))}
        {/each}
      </ul>
      {@render more('parks', near.parks.length)}
      <Source by="NParks" via="data.gov.sg" href={file.sources.park.url} asOf={when(file.sources.park)} />
    </section>

    <!-- ── Good to know ── -->
    <section class="group" style="--i: 3">
      <h3>Good to know</h3>
      <p class="band">Dengue</p>
      {#if dengue.status === 'ok' && here}
        {#if here.inside}
          <p class="fact">
            The block is inside an active dengue cluster: {here.inside.locality}, <span class="num">{plural(here.inside.cases, 'case')}</span>.
          </p>
        {:else if here.nearest}
          <p class="fact">
            The nearest active dengue cluster is <span class="num">{distanceWords(here.nearest.distance)}</span> {bearingWords(here.nearest.bearing)}:
            {here.nearest.cluster.locality}, <span class="num">{plural(here.nearest.cluster.cases, 'case')}</span>.
          </p>
        {:else}
          <p class="fact">No active dengue cluster within {DENGUE_REACH / 1000} km. NEA lists <span class="num">{here.count}</span> across Singapore.</p>
        {/if}
        <Source
          by="NEA"
          via="data.gov.sg"
          href={LIVE_SOURCES.dengue.url}
          asOf="read {readAt(dengue.at)}"
          note={Number.isFinite(here.latest) ? `clusters as NEA last changed them, ${sgDay(here.latest)}` : undefined}
        />
      {:else if dengue.status === 'unavailable'}
        <p class="none">
          NEA’s dengue clusters could not be read here.
          <button class="inline" onclick={() => nearby.retryLive()}>Try again</button>
        </p>
      {:else}
        <p class="none">Reading NEA’s dengue clusters.</p>
      {/if}
      <p class="method">
        Every distance here is a straight line from the middle of the block, not the way you would walk; a station’s is to its nearest exit, a planned
        station’s to the middle of the site URA marks for it, and a cluster’s to its edge. Free lots and dengue clusters are read while this sheet is open,
        and the request names no block. Supermarkets and polyclinics are not shown: data.gov.sg has no current list of either with their locations, so Blk
        leaves them out rather than show part of one.
      </p>
    </section>
  {/if}
</div>

<style>
  .nearby {
    padding-bottom: 4px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 4px;
  }
  .where {
    min-width: 0;
    font-size: 13px;
    color: var(--ink-2);
  }
  .onmap {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 44px;
    padding: 0 15px 0 12px;
    border-radius: 999px;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--ink-2);
    box-shadow: inset 0 0 0 1px var(--line);
    transition:
      color 180ms,
      background-color 180ms,
      transform 180ms var(--ease-out);
  }
  .onmap:active {
    transform: scale(0.96);
  }
  .onmap.on {
    color: var(--ink);
    background: rgb(var(--ink-rgb) / 0.06);
  }
  .onmap path,
  .onmap circle {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  /* Struck through while the places are off the map, as the map's own switch is. */
  .onmap .off {
    stroke-dasharray: 19 19;
    stroke-dashoffset: 0;
    transition: stroke-dashoffset 260ms var(--ease-out);
  }
  .onmap.on .off {
    stroke-dashoffset: 19;
  }

  /* The four groups: each a title, then short lists, each list with its sources under it. */
  .group {
    margin-top: 22px;
    padding-top: 16px;
    border-top: 0.5px solid var(--line);
    animation: rise-in 520ms var(--ease-out) both;
    animation-delay: calc(80ms + var(--i) * 70ms);
  }
  .group:first-of-type {
    margin-top: 10px;
  }
  h3 {
    margin: 0 0 2px;
    font: var(--sheet-part);
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }
  .band {
    margin-top: 16px;
    font: var(--sheet-label);
    letter-spacing: var(--sheet-label-track);
    text-transform: uppercase;
    color: var(--ink-2);
  }
  h3 + .band {
    margin-top: 10px;
  }
  .places {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .places li {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
    column-gap: 12px;
    padding: 9px 0;
    border-bottom: 0.5px solid var(--line-soft);
  }
  .name {
    min-width: 0;
    font-size: 14.5px;
    font-weight: 600;
    letter-spacing: -0.005em;
    text-wrap: pretty;
  }
  .dist {
    font-size: 14px;
    font-weight: 500;
  }
  .meta,
  .coming,
  .live {
    grid-column: 1 / -1;
    margin-top: 1px;
    font-size: 12.5px;
    line-height: 1.4;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  /* A line still to come to an open station: said as LTA says it. */
  .coming {
    color: var(--ink);
  }
  /* A tag before a name: planned is drawn dashed, as proposed work is on a drawing. */
  .tag {
    display: inline-block;
    margin-right: 7px;
    padding: 2px 6px 1px;
    border: 1px dashed var(--ink-2);
    border-radius: 6px;
    font: 600 11px/1.2 var(--font-mark);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    vertical-align: 2px;
  }
  .tag.soft {
    margin: 0 0 0 7px;
    border-style: solid;
    border-color: var(--line);
    color: var(--ink-2);
  }
  .planned .name {
    font-weight: 600;
  }
  /* The live count: the figure first, in the figures' face, when its car park reported. */
  .live {
    margin-top: 3px;
    font-size: 13.5px;
    color: var(--ink);
    animation: fade-in 300ms var(--ease-out) both;
  }
  .live .num {
    font-weight: 500;
  }
  .live .at {
    color: var(--ink-2);
    font-size: 12px;
  }
  .live.full .num:first-child {
    color: var(--no);
  }
  .live.quiet {
    font-size: 12.5px;
    color: var(--ink-2);
  }
  .more {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    margin: 0 -2px;
    padding: 0 2px;
    font-size: 13px;
    font-weight: 600;
    color: var(--ink);
  }
  .more svg {
    transition: transform 260ms var(--spring-snappy);
  }
  .more[aria-expanded='true'] svg {
    transform: rotate(180deg);
  }
  .more path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .none {
    padding: 8px 0 2px;
    font-size: 13px;
    line-height: 1.45;
    color: var(--ink-2);
  }
  .fact {
    padding: 8px 0 2px;
    font-size: 14px;
    line-height: 1.45;
    text-wrap: pretty;
  }
  .inline {
    display: inline;
    min-height: 0;
    padding: 0;
    font: inherit;
    font-weight: 600;
    color: var(--ink);
    text-decoration: underline;
    text-decoration-color: var(--ink-3);
    text-underline-offset: 3px;
  }
  /* 44 px to the finger round a word in a sentence. */
  .inline {
    position: relative;
  }
  .inline::before {
    content: '';
    position: absolute;
    inset: -12px -6px;
  }
  .rules {
    padding: 8px 0 0;
    font-size: 12.5px;
    line-height: 1.45;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .note,
  .method {
    margin-top: 10px;
    font-size: 12.5px;
    line-height: 1.5;
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .method {
    margin-top: 18px;
    padding-top: 14px;
    border-top: 0.5px solid var(--line-soft);
  }
  .note a {
    color: var(--ink);
    font-weight: 600;
    text-decoration: underline;
    text-decoration-color: var(--ink-3);
    text-underline-offset: 3px;
  }
  .said {
    margin-top: 12px;
    font-size: 14px;
    line-height: 1.45;
  }
  .said.quiet {
    color: var(--ink-2);
  }
  .again {
    margin-top: 12px;
    height: 44px;
    padding: 0 18px;
    border-radius: 999px;
    font: 600 13.5px/1 var(--font-ui);
    box-shadow: inset 0 0 0 1px var(--line);
  }
</style>
