// QR decoding helpers: screenshot upload + live camera, both via jsQR.
import jsQR from 'jsqr';

function scanImageData(d: ImageData): string | null {
  const r = jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' });
  return r?.data || null;
}

// Decode a QR code from an uploaded image (screenshot / photo).
// Tries a few scales because screenshots are often huge or tiny.
export async function decodeQrFile(file: File): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i); i.onerror = no; i.src = url;
    });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    for (const target of [800, 1400, 400]) {
      const s = Math.min(1, target / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * s);
      canvas.height = Math.round(img.height * s);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const hit = scanImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (hit) return hit;
    }
    return null;
  } finally { URL.revokeObjectURL(url); }
}

// Live camera scanning. Returns a stop() function; calls onHit once on success.
export async function scanCamera(video: HTMLVideoElement, onHit: (text: string) => void): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false,
  });
  video.srcObject = stream;
  video.setAttribute('playsinline', 'true'); // iOS: no fullscreen takeover
  await video.play();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  let live = true;
  const stop = () => { live = false; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  const tick = () => {
    if (!live) return;
    if (video.readyState >= 2 && video.videoWidth) {
      const s = Math.min(1, 640 / video.videoWidth);
      canvas.width = video.videoWidth * s; canvas.height = video.videoHeight * s;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const hit = scanImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (hit) { stop(); onHit(hit); return; }
    }
    setTimeout(() => requestAnimationFrame(tick), 120); // ~8 fps: enough, battery-friendly
  };
  requestAnimationFrame(tick);
  return stop;
}

// Extract a rejoin key from whatever the QR/link contains:
//   https://host/#?rejoin=KEY (current), https://host/?rejoin=KEY (older links and
//   printed stickers), ?rejoin=KEY, #rejoin=KEY, bare KEY, or legacy JSON
//   {anon_id,token}.
// The `[?&#]` class is what makes the fragment form work: keys moved into the
// fragment so they are never sent to a server (see link.ts), but a sticker
// printed before that is still valid and must still scan.
export function parseRejoin(text: string): { key?: string; legacy?: { anon_id: string; token: string } } {
  const t = text.trim();
  try {
    const j = JSON.parse(t);
    if (j.anon_id && j.token) return { legacy: j };
  } catch { /* not JSON */ }
  const m = t.match(/[?&#](?:rejoin|invite)=([A-Za-z0-9_-]{8,})/);
  if (m) return { key: m[1] };
  if (/^[A-Za-z0-9_-]{12,}$/.test(t)) return { key: t };
  return {};
}
