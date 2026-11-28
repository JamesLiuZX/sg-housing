import { inTelegram, openLink } from './telegram';

/**
 * The ways a flat leaves Blk: the phone's own share sheet with the picture,
 * WhatsApp and Telegram by their public share links (no account, no API, no
 * bot), and the clipboard. Each says what happened, and none of them throws:
 * a browser without one of them simply does not offer it.
 */

/** WhatsApp's share link: it opens WhatsApp with the text written and a chat to choose. */
export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Telegram's share link: it opens Telegram with the link and the text, and a chat to choose. */
export function telegramUrl(url: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}

/** The message without the link it ends with, for Telegram, which puts the link first itself. */
export function withoutLink(message: string, url: string): string {
  return message.replace(new RegExp(`\\s*See it:\\s*${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`), '').trim();
}

/** Whether the phone's share sheet can take this picture with the text. */
export function canSharePicture(file: File | null): boolean {
  if (!file || typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/** Whether the phone has a share sheet at all (for text and a link). */
export function canShareText(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function' && !inTelegram;
}

export type Sent = 'shared' | 'cancelled' | 'unavailable' | 'failed';

/**
 * Hands the picture and the message to the phone's share sheet. Call it
 * straight from the tap, with the picture already made: browsers only let a
 * page open the share sheet in answer to a person's gesture, and a wait in
 * between can use the gesture up.
 */
export async function sharePicture(file: File | null, text: string, title: string): Promise<Sent> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return 'unavailable';
  // The link rides in the text: with files, some apps drop a separate url, and some drop the files for it.
  const data: ShareData = file && canSharePicture(file) ? { files: [file], text, title } : { text, title };
  try {
    await navigator.share(data);
    return 'shared';
  } catch (e) {
    return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

/** Opens a share link (WhatsApp's or Telegram's) the way the page is being used: inside Telegram, through it. */
export function openShare(url: string): boolean {
  return openLink(url);
}

/**
 * Puts text on the clipboard: the Clipboard API, else the old copy command
 * on a hidden field. False when neither works (a page in a frame that is not
 * allowed to, an old browser), so the caller can show the text to copy by hand.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refused: try the old way.
  }
  try {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
    document.body.appendChild(field);
    field.select();
    field.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    field.remove();
    return ok;
  } catch {
    return false;
  }
}
