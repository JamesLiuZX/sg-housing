<script lang="ts">
  import { onMount } from 'svelte';
  import type { Viewer } from '../engine/Viewer';
  import type { Session } from '../ui/session.svelte';
  import { linkQuery, shareUrl } from './link.svelte';
  import { composePicture, pictureName, readLook, toJpeg } from './picture';
  import { canSharePicture, copyText, openShare, sharePicture, telegramUrl, whatsappUrl, withoutLink } from './send';
  import { inTelegram, miniAppLink } from './telegram';
  import { captionFor, messageFor } from './words';

  /**
   * Send this flat: a picture of the view as it stands, with our caption, and
   * the ways out. The phone's own share sheet takes the picture with the
   * message and link; WhatsApp and Telegram take the message and link (the
   * link unfurls into a preview there); Copy link takes the link alone.
   *
   * The picture is made as the sheet opens, from the settled frame, so it is
   * ready by the time a thumb reaches the button: the share sheet must open
   * straight from the tap.
   */
  let { session, viewer }: { session: Session; viewer: Viewer | null } = $props();

  // The view as it was when the sheet opened: the sheet covers the page, so nothing changes under it.
  // svelte-ignore state_referenced_locally
  const caption = captionFor(session);
  // svelte-ignore state_referenced_locally
  const url = shareUrl(session);
  // svelte-ignore state_referenced_locally
  const message = messageFor(session, url);
  // svelte-ignore state_referenced_locally
  const query = linkQuery(session) ?? '';
  /** Inside Telegram a bot's Mini App, once there is one, opens the flat in Telegram itself. */
  const tgLink = miniAppLink(query) ?? url;
  const tgShare = telegramUrl(tgLink, withoutLink(message, url));
  const waShare = whatsappUrl(message);
  const name = pictureName(caption);
  const alt = `Picture of the model, ${caption.title}, ${caption.flat.map((r) => r.text).join('')}. ${caption.line} Computer-generated model, not a photograph.`;

  let src = $state<string | null>(null);
  let file = $state.raw<File | null>(null);
  let size = $state({ w: 1080, h: 1300 });
  let drawing = $state(true);
  /** What the last way out came to, said once under the buttons. */
  let said = $state('');
  let copied = $state(false);
  /** The link shown to copy by hand, when the clipboard is out of reach. */
  let manual = $state(false);

  /** Whether this browser can hand files to the phone's share sheet at all, so the main button is the same before and after the picture. */
  const filesOut = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && typeof navigator.share === 'function' && !inTelegram;
  const pictureShare = $derived(canSharePicture(file));

  onMount(() => {
    let gone = false;
    let made: string | null = null;
    void (async () => {
      const shot = viewer ? await viewer.snapshot({ wait: 9000 }) : null;
      if (gone) return;
      const canvas = await composePicture(shot, caption, readLook());
      const blob = await toJpeg(canvas, 0.9);
      if (gone) return;
      drawing = false;
      if (!blob) return;
      made = URL.createObjectURL(blob);
      size = { w: canvas.width, h: canvas.height };
      file = new File([blob], name, { type: 'image/jpeg' });
      src = made;
    })();
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  });

  async function sendPicture(): Promise<void> {
    said = '';
    const r = await sharePicture(file, message, caption.title);
    if (r === 'failed' || r === 'unavailable') said = 'The share sheet did not open. WhatsApp, Telegram and Copy link still work.';
  }

  /** Inside Telegram, links go out through Telegram; elsewhere they are ordinary links. */
  function via(e: MouseEvent, href: string): void {
    if (!inTelegram) return;
    e.preventDefault();
    openShare(href);
  }

  let reset: ReturnType<typeof setTimeout> | undefined;
  async function copy(): Promise<void> {
    said = '';
    clearTimeout(reset);
    if (await copyText(url)) {
      copied = true;
      manual = false;
      reset = setTimeout(() => (copied = false), 2400);
    } else {
      manual = true;
    }
  }

  function selectAll(e: Event): void {
    (e.currentTarget as HTMLInputElement).select();
  }
</script>

<div class="send">
  <figure class="picture" style:aspect-ratio="{size.w} / {size.h}">
    {#if src}
      <img {src} {alt} width={size.w} height={size.h} />
    {:else}
      <div class="wait" class:drawing aria-live="polite">
        <span>{drawing ? 'Drawing the picture' : 'The picture could not be made. The link carries the flat.'}</span>
      </div>
    {/if}
  </figure>

  <p class="message" aria-label="The message that goes with it">{withoutLink(message, url)} See it: <span class="link">{url}</span></p>

  <div class="ways">
    {#if inTelegram}
      <!-- Inside Telegram, its own chat picker: the link unfurls there into the preview card. -->
      <a class="btn btn-primary main" href={tgShare} onclick={(e) => via(e, tgShare)}>
        Send to a Telegram chat
        <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M17.2 3.4 2.9 9a.5.5 0 0 0 0 .9l3.6 1.3 1.4 4.4c.1.4.6.5.9.2l2-2 3.6 2.7c.3.2.7 0 .8-.3l2.6-11.9c.1-.4-.3-.7-.6-.6ZM6.5 11.2l8-5.6-6 6.7-.4 3" /></svg>
      </a>
    {:else if filesOut && (drawing || pictureShare)}
      <button class="btn btn-primary main" onclick={sendPicture} disabled={!pictureShare}>
        Send picture and link
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 11.5V2.5M5.5 5.5 9 2l3.5 3.5M3.5 9.5v5h11v-5" /></svg>
      </button>
    {:else if src}
      <a class="btn btn-primary main" href={src} download={name}>
        Save picture
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2.5v9M5.5 8 9 11.5 12.5 8M3.5 14.5h11" /></svg>
      </a>
    {:else if drawing}
      <button class="btn btn-primary main" disabled>Save picture</button>
    {/if}
    <div class="row" style:--n={inTelegram ? 2 : 3}>
      <a class="way glass" href={waShare} target="_blank" rel="noopener noreferrer" onclick={(e) => via(e, waShare)}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M3.6 16.4 4.6 13A7 7 0 1 1 7.2 15.6Z" />
          <path d="M7.4 6.6c.3-.5.9-.5 1.1 0l.5 1.2c.1.3 0 .6-.2.8l-.4.4c.4.9 1.2 1.7 2.1 2.1l.4-.4c.2-.2.5-.3.8-.2l1.2.5c.5.2.5.8 0 1.1-.6.5-1.4.7-2.2.4a6.2 6.2 0 0 1-3.7-3.7c-.3-.8-.1-1.6.4-2.2Z" />
        </svg>
        WhatsApp
        <span class="visually-hidden">(opens WhatsApp)</span>
      </a>
      {#if !inTelegram}
        <a class="way glass" href={tgShare} target="_blank" rel="noopener noreferrer">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M17.2 3.4 2.9 9a.5.5 0 0 0 0 .9l3.6 1.3 1.4 4.4c.1.4.6.5.9.2l2-2 3.6 2.7c.3.2.7 0 .8-.3l2.6-11.9c.1-.4-.3-.7-.6-.6ZM6.5 11.2l8-5.6-6 6.7-.4 3" /></svg>
          Telegram
          <span class="visually-hidden">(opens Telegram)</span>
        </a>
      {/if}
      <button class="way glass" onclick={copy} aria-live="polite">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          {#if copied}
            <path d="m5 10.4 3.2 3.2L15.4 6.4" />
          {:else}
            <path d="M8.6 11.4a3 3 0 0 0 4.2 0l2.4-2.4a3 3 0 0 0-4.2-4.2l-.9.9M11.4 8.6a3 3 0 0 0-4.2 0L4.8 11a3 3 0 0 0 4.2 4.2l.9-.9" />
          {/if}
        </svg>
        {copied ? 'Copied' : 'Copy link'}
      </button>
    </div>
    {#if manual}
      <label class="manual">
        <span>The clipboard is out of reach here. Copy the link from this field:</span>
        <input readonly value={url} onfocus={selectAll} onclick={selectAll} />
      </label>
    {/if}
    {#if said}<p class="said" role="status">{said}</p>{/if}
  </div>
</div>

<style>
  .send {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-top: 4px;
  }

  /* The picture as it will arrive: held like a print, at a height that leaves the ways out in reach. */
  .picture {
    align-self: center;
    margin: 0;
    height: min(36dvh, 330px);
    max-width: 100%;
    border-radius: 14px;
    overflow: hidden;
    background: rgb(var(--ink-rgb) / 0.04);
    box-shadow:
      0 0 0 0.5px var(--line),
      0 18px 36px -22px rgb(0 0 0 / 0.45);
  }
  .picture img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    animation: develop 520ms var(--ease-out) both;
    -webkit-touch-callout: default;
    user-select: auto;
  }
  @keyframes develop {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
  }
  .wait {
    position: relative;
    display: grid;
    place-items: center;
    height: 100%;
    padding: 18px;
    text-align: center;
    font-size: 13px;
    color: var(--ink-2);
    background: rgb(var(--ink-rgb) / 0.04);
    overflow: hidden;
  }
  /* A slow sweep while the frame settles: the picture is being made, not stuck. */
  .wait.drawing::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(100deg, transparent 30%, rgb(var(--surface-rgb) / 0.55) 50%, transparent 70%);
    animation: sweep 1.6s var(--ease-move) infinite;
  }
  @keyframes sweep {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(100%);
    }
  }
  /* With less motion asked for, the frame says it is being made by a still veil, not a sweep. */
  @media (prefers-reduced-motion: reduce) {
    .wait.drawing::after {
      animation: none;
      background: rgb(var(--surface-rgb) / 0.3);
    }
  }

  .message {
    font-size: 13px;
    line-height: 1.42;
    color: var(--ink-2);
    overflow-wrap: anywhere;
    user-select: text;
    -webkit-user-select: text;
  }
  /* The link as an address: the mono face, a little smaller, free to break anywhere. */
  .link {
    font-family: var(--font-mono);
    font-size: 11.5px;
    letter-spacing: -0.01em;
    word-break: break-all;
  }

  .ways {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .main {
    width: 100%;
    text-decoration: none;
  }
  .main:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .main svg path,
  .way path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .row {
    display: grid;
    grid-template-columns: repeat(var(--n, 3), 1fr);
    gap: 8px;
  }
  .way {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 48px;
    padding: 0 8px;
    border-radius: 999px;
    font-weight: 600;
    font-size: 13.5px;
    letter-spacing: -0.005em;
    white-space: nowrap;
    color: var(--ink);
    text-decoration: none;
    transition: transform 180ms var(--ease-out);
  }
  .way:active {
    transform: scale(0.96);
  }
  .way svg {
    flex: none;
  }

  .manual {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12.5px;
    color: var(--ink-2);
  }
  .manual input {
    height: 44px;
    padding: 0 12px;
    border-radius: 12px;
    border: 0.5px solid var(--line);
    background: rgb(var(--ink-rgb) / 0.04);
    color: var(--ink);
    font: 400 13px/1 var(--font-mono);
    user-select: text;
    -webkit-user-select: text;
  }
  .said {
    font-size: 12.5px;
    color: var(--ink-2);
  }

  /* A wide screen: the picture on the left, the message and the ways out stacked beside it, all in view at once. */
  @media (min-width: 820px) {
    .send {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-rows: auto 1fr;
      column-gap: 22px;
      row-gap: 14px;
      align-items: start;
    }
    .picture {
      grid-row: 1 / span 2;
      height: min(52dvh, 330px);
    }
    .message,
    .ways {
      grid-column: 2;
    }
    .row {
      grid-template-columns: 1fr;
    }
    .way {
      justify-content: flex-start;
      padding: 0 18px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .wait.drawing::after {
      animation: none;
      opacity: 0;
    }
  }
</style>
