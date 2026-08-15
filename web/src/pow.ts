// Client side of the anti-sybil proof of work (see server/sybil.js).
//
// One case costs about a second of phone CPU; the server raises the difficulty
// for every extra case from the same network on the same day, so a person
// mass-producing fake cases out of boredom pays exponentially more each time
// while a genuine arrival barely notices.
export type Pow = { challenge: string; nonce: string };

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
    const r = await fetch('/api/pow');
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
