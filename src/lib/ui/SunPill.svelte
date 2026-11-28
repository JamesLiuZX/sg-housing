<script lang="ts">
  import { onMount } from 'svelte';
  import { slide } from 'svelte/transition';
  import { forecastAt, LIVE_SOURCES, loadForecast, sgClock, sgNow, weatherWords, type ForecastFeed } from '../data';
  import { clock } from '../sg/solar';
  import { T0, T1 } from './arc';
  import { ms } from './motion';
  import type { Session } from './session.svelte';
  import Source from './Source.svelte';
  import SunArc from './SunArc.svelte';

  /**
   * The compact sun: the time, the day's arc to drag along, Now, and play. For
   * walking and for the block, where the full sheet would cover the view.
   *
   * Now sets the model to the present time and month in Singapore, the sun
   * gliding there from wherever it was, and keeps it there as the minutes
   * pass, until the sun is moved. The day on the strip runs from 5 am to 9
   * pm; after dark the sun rests at the end of it, the night looking as the
   * night does, and the readout says the true time. For a real block the
   * strip then opens a line under the time: NEA's two-hour forecast for the
   * nearest of NEA's areas, with NEA as the source. It is part of the strip,
   * so it covers nothing; when the forecast cannot be read, Now still sets
   * the time and the strip stays as it was.
   */
  let { session }: { session: Session } = $props();

  /** "28 Nov": the day a two-hour forecast is for, its year plain from the clock. */
  const dayOf = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });
  /** The forecast is asked again after this long while the model shows now. */
  const FORECAST_EVERY_MS = 5 * 60_000;

  let present = $state(Date.now());
  const today = $derived(sgNow(present));
  const target = $derived(Math.min(T1, Math.max(T0, today.minutes)));
  /** The model shows now: the sun on its way to the present time, in the present month. */
  const isNow = $derived(Math.abs(session.aim - target) < 1 && session.month === today.month && !session.playing);
  const block = $derived(session.block);
  let feed = $state.raw<ForecastFeed | null>(null);
  let asked = 0;
  const weather = $derived(isNow && block ? forecastAt(feed, block, present) : null);

  async function readWeather(): Promise<void> {
    asked = Date.now();
    const r = await loadForecast();
    if (r.status === 'ok') feed = r.data;
  }

  function toNow(): void {
    present = Date.now();
    const t = sgNow(present);
    session.setMonth(t.month);
    session.scrub(Math.min(T1, Math.max(T0, t.minutes)));
    if (block) void readWeather();
  }

  // While the model shows now, the sun keeps time with the clock, and the forecast is asked again now and then.
  onMount(() => {
    const id = setInterval(() => {
      const following = isNow;
      present = Date.now();
      if (!following) return;
      const t = sgNow(present);
      if (session.month !== t.month) session.setMonth(t.month);
      const m = Math.min(T1, Math.max(T0, t.minutes));
      if (Math.abs(session.aim - m) >= 1) session.scrub(m);
      if (block && Date.now() - asked > FORECAST_EVERY_MS) void readWeather();
    }, 20_000);
    return () => clearInterval(id);
  });
</script>

<div class="pill glass" class:open={!!weather}>
  <div class="row">
    <p class="time num">{isNow ? clock(today.minutes) : clock(session.minutes)}</p>
    <div class="track"><SunArc {session} compact /></div>
    <button class="now" class:on={isNow} aria-pressed={isNow} onclick={toNow} aria-label="Now: the time and month in Singapore">Now</button>
    <button class="play" class:on={session.playing} onclick={() => session.togglePlay()} aria-label={session.playing ? 'Pause' : 'Play the day'}>
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
        <path class="i-play" d="M7.2 5.1v9.8a.6.6 0 0 0 .9.5l7.6-4.9a.6.6 0 0 0 0-1L8.1 4.6a.6.6 0 0 0-.9.5Z" />
        <path class="i-pause" d="M6.4 5h2.4v10H6.4zM11.2 5h2.4v10h-2.4z" />
      </svg>
    </button>
  </div>
  {#if weather}
    <div class="weather" transition:slide={{ duration: ms(260) }}>
      <p class="says" aria-live="polite">{weatherWords(weather.forecast)}, {weather.name}</p>
      <Source by="NEA" via="data.gov.sg" href={LIVE_SOURCES.forecast.url} asOf="{dayOf(weather.from)}, to {sgClock(weather.to)}" />
    </div>
  {/if}
</div>

<style>
  /* A capsule; with the weather open under the time, a rounded slab, the corners easing between. */
  .pill {
    width: 100%;
    padding: 6px 6px 6px 16px;
    border-radius: 28px;
    transition: border-radius 260ms var(--ease-out);
  }
  .pill.open {
    border-radius: 22px;
  }
  .row {
    display: grid;
    grid-template-columns: auto 1fr auto auto;
    align-items: center;
    gap: 12px;
  }
  .time {
    min-width: 8ch;
    font-size: 16px;
    font-weight: 500;
    letter-spacing: -0.02em;
  }
  .track {
    min-width: 0;
  }
  .play,
  .now {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    box-shadow: inset 0 0 0 1px var(--line);
    transition:
      background-color 220ms,
      color 220ms,
      transform 200ms var(--ease-out);
  }
  /* Now sits close to play: the two buttons of the strip. */
  .now {
    margin-right: -6px;
    font: 700 13px/1 var(--font-mark);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .play:active,
  .now:active {
    transform: scale(0.92);
  }
  .play.on,
  .now.on {
    background: var(--ink);
    color: var(--surface);
    box-shadow: none;
  }
  .play path {
    fill: currentColor;
    transform-origin: 10px 10px;
    transition:
      opacity 180ms,
      transform 320ms var(--spring-snappy);
  }
  .i-pause,
  .on .i-play {
    opacity: 0;
    transform: scale(0.5);
  }
  .on .i-pause {
    opacity: 1;
    transform: none;
  }

  /* The weather now, under the time, while the model shows now. */
  .weather {
    padding: 2px 10px 6px 0;
  }
  .says {
    font-size: 13.5px;
    font-weight: 600;
    letter-spacing: -0.005em;
    line-height: 1.3;
  }
  .weather :global(.source) {
    margin-top: 1px;
    font-size: 10.5px;
  }
</style>
