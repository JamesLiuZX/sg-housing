<script lang="ts">
  import { COVER_AGE, type Cover } from '../sg/buying';

  /**
   * The lease against the youngest buyer's life, to scale: a line from today
   * to the month the lease ends, and the year they turn 95 marked on it,
   * inside the lease or past its end. Past the end, the years to 95 are drawn
   * dashed in the colour that means conditions apply: that gap is what CPF
   * Board and HDB pro-rate for. The sentence beside it says the same in
   * words, so the drawing is hidden from screen readers.
   */
  let { cover, endWords, nowYear }: { cover: Cover; endWords: string; nowYear: number } = $props();

  let width = $state(0);
  const H = 60;
  const PAD = 2;
  const Y = 31;
  /** DM Mono at 10 px is about this wide per character: enough to keep two labels apart. */
  const CHAR = 6.2;

  const years = $derived(cover.left / 12);
  /** Years from today to their 95th birthday, about; none when they are past 95 already. */
  const to95 = $derived(COVER_AGE - cover.age);
  const span = $derived(Math.max(years, to95, 1) * 1.03);
  const x = (y: number) => PAD + (Math.max(0, y) / span) * Math.max(1, width - 2 * PAD);
  const short = $derived(to95 > years);

  const startText = $derived(`${cover.age} today`);
  const endText = $derived(`${endWords} · ${cover.toAge}`);
  const markText = $derived(`95 · ${nowYear + to95}`);
  /** The start label only where it clears the end label. */
  const roomForStart = $derived(PAD + startText.length * CHAR + 10 < x(years) - endText.length * CHAR);
  const markAnchor = $derived(x(to95) < 30 ? 'start' : x(to95) > width - 30 ? 'end' : 'middle');
</script>

<figure class="line" bind:clientWidth={width} aria-hidden="true">
  {#if width > 0}
    <svg {width} height={H} viewBox="0 0 {width} {H}">
      <line class="lease" x1={x(0)} x2={x(years)} y1={Y} y2={Y} style:--len="{Math.max(1, x(years) - x(0))}px" />
      {#if short}<line class="gap" x1={x(years) + 3} x2={x(to95)} y1={Y} y2={Y} />{/if}
      {#if to95 > 0}
        <line class="mark" x1={x(to95)} x2={x(to95)} y1={Y - 8} y2={Y + 8} />
        <text class="k" x={x(to95)} y={Y - 14} text-anchor={markAnchor}>{markText}</text>
      {/if}
      {#if roomForStart}<text class="k" x={x(0)} y={Y + 23} text-anchor="start">{startText}</text>{/if}
      <text class="k strong" x={x(years)} y={Y + 23} text-anchor="end">{endText}</text>
    </svg>
  {/if}
</figure>

<style>
  .line {
    margin: 14px 0 4px;
  }
  svg {
    display: block;
    overflow: visible;
  }
  .lease {
    stroke: var(--ink);
    stroke-width: 6;
    stroke-linecap: round;
    /* The lease runs out from today, once, when an age is given. */
    stroke-dasharray: var(--len) var(--len);
    stroke-dashoffset: 0;
    animation: run-out 720ms var(--ease-move) both;
  }
  .gap {
    stroke: var(--amber);
    stroke-width: 2;
    stroke-dasharray: 2 5;
    stroke-linecap: round;
    animation: fade-in 320ms 520ms var(--ease-out) both;
  }
  .mark {
    stroke: var(--ink);
    stroke-width: 1.5;
  }
  .k {
    font: 500 10px/1 var(--font-mono);
    letter-spacing: 0.02em;
    fill: var(--ink-2);
  }
  .k.strong {
    fill: var(--ink);
  }
  @keyframes run-out {
    from {
      stroke-dashoffset: var(--len);
    }
  }
</style>
