// Saving things to the phone, not just throwing them at the share sheet.
//
// The old code called navigator.share() first for everything. On iOS that is
// right — the sheet has "Save Image" and no other way exists. On Android it is
// wrong: the sheet offers chat apps, and a person under stress ends up sending
// their own recovery QR to a stranger instead of keeping it. Android has a real
// file system, so a plain <a download> lands the picture in /Download where the
// gallery and Files app both find it.
//
// So: save first (download), share as a separate, clearly-labelled action.

export type Platform = 'ios' | 'android' | 'desktop';

export function platform(): Platform {
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) return 'android';
  // iPadOS 13+ reports as Macintosh but has touch points
  if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'desktop';
}

export function canShareFiles(file?: File): boolean {
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (!nav.share || !nav.canShare) return false;
  // Without a sample file we cannot ask precisely, so ask with a tiny stand-in
  // of the type we actually send. Chrome on desktop has navigator.share but
  // refuses files: the old check (`!!nav.canShare`) said yes there, and the
  // button then did nothing at all when pressed.
  const probe = file || new File([new Uint8Array(1)], 'probe.png', { type: 'image/png' });
  try { return !!nav.canShare({ files: [probe] }); } catch { return false; }
}

// Can we share anything at all (text/URL)? Used as the fallback route when the
// platform refuses files.
export function canShareText(): boolean {
  return !!(navigator as Navigator).share;
}

export async function shareText(text: string, title?: string): Promise<boolean> {
  if (!navigator.share) return false;
  try { await navigator.share({ text, title }); return true; }
  catch (e) { return (e as DOMException)?.name === 'AbortError'; }
}

export type ShareResult = 'shared' | 'cancelled' | 'unsupported' | 'failed';

// Share a file. The blob must already exist when this is called: navigator.share
// requires transient user activation, and awaiting an image decode inside the
// click handler burns it (iOS/Safari then throws NotAllowedError and the button
// looks broken). Callers pre-build the picture; see KeepCard.
export async function shareFile(blob: Blob, name: string, title?: string): Promise<ShareResult> {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (!canShareFiles(file)) return 'unsupported';
  try { await navigator.share({ files: [file], title }); return 'shared'; }
  catch (e) {
    const n = (e as DOMException)?.name;
    if (n === 'AbortError') return 'cancelled';
    return 'failed';
  }
}

// Back-compat boolean wrapper (cancel counts as success: the user decided).
export async function shareBlob(blob: Blob, name: string, title?: string): Promise<boolean> {
  const r = await shareFile(blob, name, title);
  return r === 'shared' || r === 'cancelled';
}

// Plain download. Returns false when the browser refused (rare; some in-app
// webviews block programmatic downloads) so the caller can offer sharing.
export function downloadBlob(blob: Blob, name: string): boolean {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch { return false; }
}

// "Keep this file": download where downloads work (Android, desktop), share
// sheet where that is the only route to the photo roll (iOS/Safari).
export async function saveBlob(blob: Blob, name: string, title?: string): Promise<'saved' | 'shared' | 'failed'> {
  const p = platform();
  if (p === 'ios') {
    if (await shareBlob(blob, name, title)) return 'shared';
    return downloadBlob(blob, name) ? 'saved' : 'failed';
  }
  if (downloadBlob(blob, name)) return 'saved';
  return (await shareBlob(blob, name, title)) ? 'shared' : 'failed';
}

// Fetch an authenticated endpoint and keep the result as a file, instead of
// window.open()-ing a URL with the token in it (which leaks the token into
// history and, on Android, often opens a blank tab instead of downloading).
export async function saveUrl(url: string, name: string, headers: Record<string, string> = {}, title?: string) {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(String(r.status));
  return saveBlob(await r.blob(), name, title);
}

// --- The recovery card as a picture -------------------------------------
// A bare QR in the gallery is a mystery three weeks later. This draws a small
// poster: what it is, the ID, the QR, and a reminder that the PIN is not on it.
export async function qrCardPng(svg: SVGElement, opts: {
  anonId: string; caption: string; note: string; site?: string;
}): Promise<Blob | null> {
  const xml = new XMLSerializer().serializeToString(svg);
  const url = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(xml)));
  const img = await new Promise<HTMLImageElement | null>(ok => {
    const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url;
  });
  if (!img) return null;

  const W = 900, H = 1180, pad = 60, qr = W - 2 * pad;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
  // accent band
  x.fillStyle = '#0a7d5f'; x.fillRect(0, 0, W, 16);

  x.fillStyle = '#0f172a';
  x.textAlign = 'center';
  x.font = '600 40px system-ui, -apple-system, "Segoe UI", sans-serif';
  x.fillText(opts.site || 'refugeestatus.eu', W / 2, 100);
  x.fillStyle = '#475569';
  x.font = '400 28px system-ui, -apple-system, "Segoe UI", sans-serif';
  wrap(x, opts.caption, W / 2, 152, W - 2 * pad, 36);

  x.fillStyle = '#ffffff';
  x.drawImage(img, pad, 210, qr, qr);

  const y = 210 + qr + 70;
  x.fillStyle = '#0f172a';
  x.font = '600 46px ui-monospace, SFMono-Regular, Menlo, monospace';
  x.fillText(opts.anonId, W / 2, y);
  x.fillStyle = '#64748b';
  x.font = '400 26px system-ui, -apple-system, "Segoe UI", sans-serif';
  wrap(x, opts.note, W / 2, y + 52, W - 2 * pad, 34);

  return new Promise(ok => c.toBlob(b => ok(b), 'image/png'));
}

function wrap(x: CanvasRenderingContext2D, text: string, cx: number, top: number, max: number, lh: number) {
  const words = text.split(/\s+/);
  let line = '', y = top;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (x.measureText(test).width > max && line) { x.fillText(line, cx, y); line = w; y += lh; }
    else line = test;
  }
  if (line) x.fillText(line, cx, y);
}
