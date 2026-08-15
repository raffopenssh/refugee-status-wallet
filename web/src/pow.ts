// Client side of the anti-sybil proof of work (see server/sybil.js).
//
// One case costs about a second of phone CPU; the server raises the difficulty
// for every extra case from the same network on the same day, so a person
// mass-producing fake cases out of boredom pays exponentially more each time
// while a genuine arrival barely notices.
export type Pow = { challenge: string; nonce: string };

// The device anchor. A random number the browser makes up about itself the
// first time it is asked, kept in localStorage. It is not a fingerprint: it
// measures nothing about the device, it cannot be recomputed after the user
// clears the app, and the server keeps only a peppered hash for two days,
// never next to a case. Its only job is to make the fifth case from one
// browser cost more than the first, which a per-network counter cannot do for
// someone on mobile data. Nothing is ever asked of the user for this.
function deviceAnchor(): string | null {
  try {
    let a = localStorage.getItem('device_anchor');
    if (!a) {
      a = Array.from(crypto.getRandomValues(new Uint8Array(12)))
        .map(b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('device_anchor', a);
    }
    return a;
  } catch { return null; } // private mode / storage blocked: just pay base price
}

// Header, not query string, so it never reaches a URL or an access log.
export function deviceHeaders(): Record<string, string> {
  const a = deviceAnchor();
  return a ? { 'X-Device': a } : {};
}

const enc = new TextEncoder();

function leadingZeroBits(buf: Uint8Array): number {
  let n = 0;
  for (const b of buf) {
    if (b === 0) { n += 8; continue; }
    n += Math.clz32(b) - 24;
    break;
  }
  return n;
}

// Solves in chunks so the UI thread keeps painting the progress hint.
export async function solvePow(onProgress?: (hashes: number) => void): Promise<Pow | null> {
  let challenge = '', bits = 0;
  try {
    const r = await fetch('/api/pow', { headers: deviceHeaders() });
    if (!r.ok) return null;
    ({ challenge, bits } = await r.json());
  } catch { return null; }
  if (!bits) return { challenge, nonce: '0' };
  for (let nonce = 0; ; nonce++) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`${challenge}:${nonce}`)));
    if (leadingZeroBits(h) >= bits) return { challenge, nonce: String(nonce) };
    if (nonce % 512 === 0) {
      onProgress?.(nonce);
      await new Promise(r => setTimeout(r, 0));
    }
  }
}
