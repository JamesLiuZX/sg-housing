<script lang="ts">
  import {
    CEA_SOURCE,
    DEMO_TAKEN,
    demoAround,
    isDemoHit,
    LIVE_SOURCES,
    loadAround,
    loadBlockIndexInfo,
    PROPERTY_SOURCE,
    RENT_SOURCE,
    RESALE_SOURCE,
    type AroundFile,
    type Manifest
  } from '../../data';
  import type { Viewer } from '../../engine/Viewer';
  import { templates } from '../../plan/templates';
  import { dayWords } from '../format';
  import MapCredit from '../MapCredit.svelte';
  import { ok, roadName } from '../place';
  import type { Session } from '../session.svelte';
  import Source from '../Source.svelte';

  /**
   * How Blk works. What is real, what is typical, where every figure comes
   * from, and what Blk does with your data: the page a civil servant or a
   * journalist reads to decide whether to trust it. Short and exact; every
   * sentence is checked against the code it describes (named beside it here),
   * so when the code changes, so must this.
   *
   * The datasets' dates and the Open Data Licence notice come from the block
   * index's own manifest (public/blocks/manifest.json), so they are always
   * those of the copy the app carries. Offline, the same notice is given from
   * what the app was built with.
   *
   * Shown inside the shared Sheet by Sheets.svelte, which supplies the title
   * and the way to close. This file is the whole of the sheet's content.
   */
  let { session }: { session: Session; viewer: Viewer | null } = $props();

  let manifest = $state.raw<Manifest | null>(null);
  /** Blk's copy of the places round every block, for what it holds and its Open Data Licence notice. */
  let aroundFile = $state.raw<AroundFile | null>(null);
  $effect(() => {
    const ctl = new AbortController();
    void loadBlockIndexInfo(ctl.signal).then((r) => {
      if (r.status === 'ok') manifest = r.data;
    });
    void loadAround().then((r) => {
      if (r.status === 'ok' && !ctl.signal.aborted) aroundFile = r.data;
    });
    return () => ctl.abort();
  });
  /** Offline, the demo block's copy names the same datasets, from the same build. */
  const around = $derived(aroundFile ?? demoAround());
  /** Every dataset the places round a block come from, in the order Nearby shows them, as data.gov.sg titles each. */
  const aroundNames = $derived.by(() => {
    const s = around.sources;
    return [s.mrt, s.rail, s.carpark, ...s.school, ...s.centre, s.food, s.park].map((x) => x.name);
  });
  /** What is read live, as it stands: free car park lots and dengue clusters while Nearby is open, the forecast with Now. */
  const liveNames = [LIVE_SOURCES.carpark.name, LIVE_SOURCES.dengue.name, LIVE_SOURCES.forecast.name];
  /** "a, b and c". */
  const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

  /** A dataset's day, as data.gov.sg gives it, in Singapore (as Nearby's are). */
  const day = (iso: string | null | undefined) => (iso ? dayWords(iso, { sg: true }) || null : null);
  const updated = (id: string) => day(manifest?.sources.find((s) => s.id === id)?.lastUpdatedAt);
  const built = $derived(day(manifest?.built));
  const footprints = $derived(manifest?.sources.find((s) => /existing building/i.test(s.name)) ?? null);

  /** The block on screen, if there is one, and when its records were read. */
  const hit = $derived(session.place?.hit ?? null);
  const read = $derived.by(() => {
    const at = session.place?.facts.status === 'ok' ? session.place.facts.fetchedAt : session.place?.resales.status === 'ok' ? session.place.resales.fetchedAt : null;
    return at ? `${dayWords(at)}, ${new Date(at).toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit' })}` : null;
  });
  const bundled = $derived(!!hit && isDemoHit(hit));
  const storeys = $derived(ok(session.place?.facts)?.storeys ?? null);

  const LICENCE = 'https://data.gov.sg/open-data-licence';
  /** What the app was built with, for when the manifest cannot be read. */
  const NOTICE =
    'Contains information from HDB Existing Building and HDB Property Information from data.gov.sg which is made available under the terms of the Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence';
</script>

<div class="method">
  <p class="lead">
    Blk draws the real block from HDB’s records and stands a typical flat in it. This page says which parts are records, which are typical, which Blk works out
    itself, and what it cannot know.
  </p>

  <!-- data/blocks.ts, scripts/build-blocks.mjs, data/datagov.ts, data/neighbours.ts, data/tiles.ts -->
  <section>
    <h3>What is a record</h3>
    <p>
      <strong>The block.</strong> Where it stands and its shape, from HDB’s outline of every one of its
      <span class="num">{(manifest?.blocks ?? 13509).toLocaleString('en-SG')}</span> buildings, simplified to within <span class="num">0.3</span>&nbsp;m. Its street, from HDB’s own
      list of blocks. Both come with Blk.
    </p>
    <Source by="HDB" via="data.gov.sg" href={footprints?.url} asOf={built ? `Blk’s copy ${built}` : undefined} note={updated(footprints?.id ?? '') ? `dataset updated ${updated(footprints?.id ?? '')}` : undefined} />
    <p>
      <strong>Its storeys, the year it was completed, and its flats.</strong> Read from HDB’s records when you open the block.
    </p>
    <Source by="HDB" via="data.gov.sg" href={PROPERTY_SOURCE.url} note={updated('d_17f5382f26140b1fdae0ba2ef6239d2f') ? `${PROPERTY_SOURCE.name}, updated ${updated('d_17f5382f26140b1fdae0ba2ef6239d2f')}` : PROPERTY_SOURCE.name} />
    <p>
      <strong>Its sales.</strong> Every resale in the block since January 2017, read when you open the block. HDB publishes each sale’s month of registration
      and a range of three storeys, not the storey itself.
    </p>
    <Source by="HDB" via="data.gov.sg" href={RESALE_SOURCE.url} asOf={read ? `read ${read}` : undefined} note="Resale flat prices" />
    <p>
      <strong>The blocks round it.</strong> HDB’s buildings within <span class="num">150</span>&nbsp;m, in the same postal sector, at the storeys HDB records. One
      with no record yet is drawn <span class="num">12</span> storeys high, or as tall as this block when it was built with it (440B beside 440A), and anything
      that rests on it says the height is estimated.
    </p>
    <!-- data/around.ts and scripts/build-around.mjs (the copy), data/live.ts (read as it stands), ui/sheets/NearbySheet.svelte, ui/SunPill.svelte -->
    <p>
      <strong>What is near.</strong> MRT and LRT stations by their exits (LTA), and stations not yet built from URA’s Master Plan, with LTA’s own word on
      when each line opens; HDB’s car parks; primary schools (MOE, placed by MSF’s student care centres in them, or by LTA’s school zones), child care centres
      and kindergartens (ECDA); hawker centres and markets (NEA); parks (NParks). These come from a copy Blk carries, made {day(around.built)}. Distances are
      straight lines from the middle of the block.
    </p>
    <p>
      <strong>What is read as it stands.</strong> While Nearby is open, HDB’s count of free lots in each car park and NEA’s dengue clusters; while Now is
      on, NEA’s two-hour forecast for the nearest of its areas. Each says when it was read.
    </p>
    <p>
      <strong>An agent.</strong> Checked against CEA’s register of salespersons as data.gov.sg publishes it, when you ask, by the name or registration number
      you type.
    </p>
    <Source by="CEA" via="data.gov.sg" href={CEA_SOURCE.url} note="Salesperson Information" />
    <p><strong>The street map under it.</strong> OneMap’s, from the Singapore Land Authority.</p>
    {#if hit && bundled}
      <p class="here">
        Blk {hit.blk} {roadName(hit.road)} comes with Blk as its records stood on {day(DEMO_TAKEN)}, so it opens with no connection.
      </p>
    {:else if hit && read}
      <p class="here">Blk {hit.blk} {roadName(hit.road)}: its records were read {read}.{#if !storeys}{' '}HDB’s record of its storeys was not to be had, so its height is estimated.{/if}</p>
    {/if}
  </section>

  <!-- plan/templates, ui/candidates.ts layoutFor, engine/furniture.ts, sg/shade.ts heights -->
  <section>
    <h3>What is typical</h3>
    <p>
      <strong>The flat.</strong> A layout Blk drew for the flat type, model, size and era that its block’s records give: not this flat’s own floor plan. HDB’s
      floor plans are its copyright, and Blk does not show them. There are <span class="num">{templates.length}</span> layouts so far, and each flat says whether its
      layout is the typical one or only the closest Blk has. A flat type Blk has not drawn is said so, and not stood in for.
    </p>
    <p><strong>Mirroring.</strong> Many flats are the mirror image of the one next door, and records do not say which. The layout can be flipped.</p>
    <p><strong>Furniture.</strong> Blk’s, at true sizes, to show scale. Bare shows only what comes with the flat.</p>
    <p>
      <strong>Storey heights.</strong> <span class="num">3.6</span>&nbsp;m for the ground storey and <span class="num">2.8</span>&nbsp;m for each one above, typical of HDB
      blocks, not measured on this one.
    </p>
  </section>

  <!-- sg/solar.ts (and solar.test.ts), sg/shade.ts, sg/rules.ts, ui/sales.ts leaseOf, sg/buying.ts -->
  <section>
    <h3>What Blk works out</h3>
    <p>
      <strong>The sun.</strong> Where the sun stands over Singapore at any minute of the 21st of any month, from the standard solar equations, checked against the
      noon sun at the solstices: <span class="num">67.9°</span> high in the north in June, <span class="num">65.2°</span> in the south in December. From that, the
      direct sun through each window of the typical layout at the storey and side chosen, with the blocks round it casting shade. Where a window of the layout opens
      onto the common corridor, the corridor of the storey above, or on the top storey the roof, shades it too, worked out from where the window and the corridor are
      drawn; in a block, a corridor along the side the flat is on is taken to run the length of that side.
    </p>
    <p class="quiet">
      Not counted: trees, buildings that are not HDB’s, blocks across the postal sector’s edge, air-con ledges and fins, cloud and haze, and light thrown back by other
      buildings.
    </p>
    <p>
      <strong>The rules.</strong> Each wall’s verdict is written by hand from HDB’s published renovation guidelines and links to the page it rests on. It is typical
      for the flat type: the flat’s own floor plan and HDB’s permit decide.
    </p>
    <p>
      <strong>Lease left.</strong> From the lease HDB recorded as left at the block’s latest resale, counted on to today; where no sale gives it, 99 years from the
      year the lease began, as its resales record it; never from the year the block was completed. A block with no resale on record has no lease given. The rules on buying, from the lease against a buyer’s age to the ethnic quotas, are written
      by hand from CPF Board’s and HDB’s pages, and each says the day it was read.
    </p>
  </section>

  <section>
    <h3>What Blk does not know</h3>
    <ul class="not">
      <li>This flat’s own plan, and any renovation since it was built.</li>
      <li>Which unit on its side it is: the flat stands where you tap.</li>
      <li>The view past the modelled blocks: trees, condominiums, landed homes, hills.</li>
      <li>The flat’s condition, its noise, and what it will sell for. Blk does not value flats.</li>
    </ul>
  </section>

  <!-- data/search.ts, data/addresses.ts, data/datagov.ts, data/tiles.ts, data/cache.ts, shortlist.svelte.ts, ui/params.ts -->
  <section>
    <h3>Your data</h3>
    <p>No account, no sign-in, no analytics, no advertising.</p>
    <p>
      Search runs on this device, over a list of every HDB block that comes with Blk. What you type or paste is not sent anywhere. Besides Blk’s own files, your
      browser talks to two services:
    </p>
    <ul class="who">
      <li>
        <strong>data.gov.sg</strong>, sent a block’s number and street when you open it, to read HDB’s records for it and for the blocks round it; its town and a flat
        type, for the town’s prices and HDB’s median rents; and, if you check an agent, the name or registration number you type, to read CEA’s register.
        While Nearby is open it also reads HDB’s live count of free car park lots and NEA’s dengue clusters, and Now reads NEA’s two-hour forecast: each is the
        whole island’s answer, the same for every block, so it says nothing about which one you are looking at.
        On Blk’s own site these go by way of Blk’s server, which keeps HDB’s records for up to a day so the next look-up is quicker, and keeps nothing about agents.
      </li>
      <li><strong>OneMap</strong>, asked for the street map round the block, so it sees which part of the map is shown.</li>
    </ul>
    <p>
      Your shortlist and the last flat you looked at stay in this browser, and records read are kept here for up to a week so a block opens faster. Clearing this
      site’s data removes both. A link you share names the flat and the view, nothing about you.
    </p>
    <p>In Sales, the youngest buyer’s age and the postal code of a parent’s or child’s home stay in this tab for the visit: never saved, and the postal code is found as a search is.</p>
  </section>

  <section>
    <h3>Credits</h3>
    <!-- The manifest's own notice, which ends with the licence's address: no full stop after it. -->
    <p class="notice">{manifest?.attribution ?? NOTICE}</p>
    <!-- Every other dataset Blk reads from data.gov.sg, named from the code that reads it, so this list cannot fall behind it. -->
    <p class="notice">
      Contains information from {list(aroundNames)}, accessed on {day(around.built)}; from {list(liveNames)}, accessed as each is read; from {RESALE_SOURCE.name}
      and {RENT_SOURCE.name}, accessed when a block’s sales are read; and from {CEA_SOURCE.name}, accessed when an agent is checked: all from data.gov.sg, which
      is made available under the terms of the Singapore Open Data Licence version 1.0.
    </p>
    <p class="quiet">The opening dates of lines still to be built are LTA’s, from the page Nearby names for each.</p>
    <p class="quiet"><a href={manifest?.licenceUrl ?? LICENCE} target="_blank" rel="noopener noreferrer">Singapore Open Data Licence</a></p>
    <div class="map"><MapCredit shown={true} /></div>
    <p class="quiet">
      Typefaces: Barlow Condensed, DM Mono and Instrument Sans, under the SIL Open Font License. Drawn with three.js. Not affiliated with HDB, the Singapore Land
      Authority, CEA or any government agency.
    </p>
  </section>
</div>

<style>
  .method {
    padding-bottom: 4px;
    font-size: 14px;
    line-height: 1.5;
  }
  .lead {
    font-size: 15.5px;
    line-height: 1.45;
    letter-spacing: -0.005em;
    text-wrap: pretty;
  }
  section {
    margin-top: 22px;
    padding-top: 14px;
    border-top: 0.5px solid var(--line);
  }
  h3 {
    margin: 0 0 8px;
    font: var(--sheet-part);
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }
  p {
    margin-top: 10px;
    text-wrap: pretty;
  }
  h3 + p {
    margin-top: 0;
  }
  strong {
    font-weight: 600;
  }
  .num {
    font-size: 13.5px;
  }
  .quiet,
  .notice {
    font-size: 12.5px;
    line-height: 1.5;
    color: var(--ink-2);
  }
  .here {
    padding: 10px 12px;
    border-radius: 12px;
    background: rgb(var(--ink-rgb) / 0.05);
    font-size: 13px;
  }
  ul {
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
  }
  li {
    position: relative;
    margin-top: 6px;
    padding-left: 16px;
  }
  li::before {
    content: '';
    position: absolute;
    left: 2px;
    top: 0.68em;
    width: 6px;
    height: 1px;
    background: var(--ink-2);
  }
  a {
    color: var(--ink);
    text-decoration: underline;
    text-decoration-color: var(--ink-3);
    text-underline-offset: 2px;
  }
  .map {
    margin-top: 10px;
  }
</style>
