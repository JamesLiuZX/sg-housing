<script lang="ts">
  import { untrack } from 'svelte';
  import { bearingWords, distanceWords, type AroundSource, type Place } from '../../data';
  import type { Viewer } from '../../engine/Viewer';
  import { nearby } from '../nearby.svelte';
  import { roadName } from '../place';
  import type { Session } from '../session.svelte';
  import Source from '../Source.svelte';

  /**
   * Nearby: what a family asks about a block. The nearest MRT and LRT
   * stations; primary schools within 1 km and between 1 and 2 km, the bands
   * Primary 1 registration uses, with MOE's own measure named and linked;
   * hawker centres and markets; parks. Each with its straight-line distance
   * and the direction it lies in, and the dataset it comes from under it.
   * Opening the sheet stands the nearest of them on the map; the switch at
   * the top takes them off again. What official data cannot place is said,
   * not guessed.
   */
  let { session }: { session: Session; viewer: Viewer | null } = $props();

  /** MOE on how home-school distance decides priority for Primary 1: the bands within 1 km, 1 to 2 km and beyond. */
  const MOE_DISTANCE = 'https://www.moe.gov.sg/primary/p1-registration/distance';
  /** OneMap's School Query, which MOE names as where a home's distance category is checked (moe.gov.sg, P1 registration, home address). */
  const SCHOOL_QUERY = 'https://www.onemap.gov.sg/school';

  const block = $derived(session.block);
  const hit = $derived(session.place?.hit ?? null);
  // Opening Nearby stands the places on the map, for this block.
  $effect(() => {
    const b = block;
    if (b) untrack(() => nearby.show(b));
  });
  const around = $derived(nearby.around);
  const mine = $derived(around.status !== 'idle' && around.postal === block?.postal);
  const near = $derived(mine && around.status === 'ok' ? around.near : null);
  const file = $derived(mine && around.status === 'ok' ? around.file : null);
  const gate = $derived(!!near && [...near.schoolsNear, ...near.schoolsFar].some((s) => s.gate));

  const when = (s: AroundSource) =>
    s.updated ? new Date(`${s.updated}T00:00:00+08:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' }) : '';
  const name = (p: Place) => (p.kind === 'mrt' ? `${p.name} MRT` : p.kind === 'lrt' ? `${p.name} LRT` : p.name);
</script>

{#snippet list(places: Place[])}
  <ul class="places">
    {#each places as p (`${p.kind}:${p.name}`)}
      <li>
        <span class="name">{name(p)}</span>
        <span class="dist num">{distanceWords(p.distance)}</span>
        <span class="meta">
          {bearingWords(p.bearing)}{#if p.exit}{` · exit ${p.exit}`}{/if}{#if p.building}{' · being built'}{/if}{#if p.gate}{' · placed by its school zone'}{/if}
        </span>
      </li>
    {/each}
  </ul>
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
    <section>
      <h3>MRT and LRT</h3>
      {@render list(near.stations)}
      <Source by="LTA" via="data.gov.sg" href={file.sources.mrt.url} asOf={when(file.sources.mrt)} note="station exits" />
    </section>

    <section>
      <h3>Primary schools</h3>
      <p class="band">Within 1 km</p>
      {#if near.schoolsNear.length}{@render list(near.schoolsNear)}{:else}<p class="none">None.</p>{/if}
      <p class="band">1 to 2 km</p>
      {#if near.schoolsFar.length}{@render list(near.schoolsFar)}{:else}<p class="none">None.</p>{/if}
      <p class="note">
        These are straight lines from the middle of the block. For Primary 1 registration MOE measures from the school's boundary to the block, and
        the distance category it gives a home is the one that counts.
        <a href={MOE_DISTANCE} target="_blank" rel="noopener noreferrer">MOE's distance bands</a>{' · '}<a href={SCHOOL_QUERY} target="_blank" rel="noopener noreferrer"
          >Check this block on OneMap's School Query</a
        >
      </p>
      <Source by="MOE" via="data.gov.sg" href={file.sources.school[0].url} asOf={when(file.sources.school[0])} note="the schools" />
      <Source by="MSF" via="data.gov.sg" href={file.sources.school[1].url} asOf={when(file.sources.school[1])} note="where they are: the student care centre in each" />
      {#if gate}
        <Source by="LTA" via="data.gov.sg" href={file.sources.school[2].url} note="school zones, drawn in 2016" />
      {/if}
    </section>

    <section>
      <h3>Hawker centres and markets</h3>
      {@render list(near.food)}
      <Source by="NEA" via="data.gov.sg" href={file.sources.food.url} asOf={when(file.sources.food)} />
    </section>

    <section>
      <h3>Parks</h3>
      {@render list(near.parks)}
      <Source by="NParks" via="data.gov.sg" href={file.sources.park.url} asOf={when(file.sources.park)} />
    </section>

    <p class="method">
      Every distance here is a straight line from the middle of the block, not the way you would walk; a station's is to its nearest exit.
      Supermarkets and polyclinics are not shown: data.gov.sg has no current list of either with their locations, so Blk leaves them out rather
      than show part of one.
    </p>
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

  section {
    margin-top: 20px;
  }
  h3 {
    margin: 0 0 4px;
    font: 600 17px/1.1 var(--font-mark);
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }
  .band {
    margin-top: 10px;
    font: 500 10.5px/1 var(--font-mono);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--ink-2);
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
  .meta {
    grid-column: 1 / -1;
    margin-top: 1px;
    font-size: 12.5px;
    color: var(--ink-2);
  }
  .none {
    padding: 8px 0;
    font-size: 13px;
    color: var(--ink-2);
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
    margin-top: 22px;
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
