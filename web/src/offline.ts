// Offline queue: check-ins made while offline are stored in
// localStorage and replayed when connectivity returns. Documents are NOT
// queued (too large for localStorage; user retries when online).
// Each queued item keeps its original timestamp in the note so the record
// stays honest about when the check-in actually happened.

export type QueuedItem = {
  path: string;                 // /api/checkin
  body: Record<string, unknown>;
  token: string;
  queued_at: string;            // ISO
};

const KEY = 'offline_queue';

export function getQueue(): QueuedItem[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
function setQueue(q: QueuedItem[]) { localStorage.setItem(KEY, JSON.stringify(q)); }

export function enqueue(item: Omit<QueuedItem, 'queued_at'>) {
  const q = getQueue();
  q.push({ ...item, queued_at: new Date().toISOString() });
  setQueue(q);
}

// Replays the queue in order; stops at the first network failure (keeps order).
// 4xx responses are dropped (permanently invalid, e.g. token rotated).
export async function flushQueue(onProgress?: (left: number) => void): Promise<number> {
  let q = getQueue();
  let sent = 0;
  while (q.length) {
    const it = q[0];
    try {
      const note = it.body.note ? `${it.body.note} [offline ${it.queued_at}]` : `[offline ${it.queued_at}]`;
      const r = await fetch(it.path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Case-Token': it.token },
        body: JSON.stringify({ ...it.body, note }),
      });
      if (!r.ok && r.status >= 500) break;      // server trouble: retry later
      q = q.slice(1); setQueue(q);              // 2xx sent, 4xx dropped
      if (r.ok) sent++;
      onProgress?.(q.length);
    } catch { break; }                          // offline again: retry later
  }
  return sent;
}

// Erasure has to include this queue.
//
// A queued check-in holds the note the person typed and their case token, in
// plain localStorage. Destroying the server-side key does nothing about it: the
// most sensitive copy would still be sitting on the device, and it would then be
// *replayed* to a case the person had just erased. So `wipeLocal()` is part of
// erasure, not a nicety.
export function clearQueue() { localStorage.removeItem(KEY); }

// Everything this app keeps on the device, in one place, so "erase" means the
// same thing here as it does on the server. Deliberately explicit rather than
// `localStorage.clear()`: this origin may be shared with nothing else today, but
// a blanket clear is the kind of code that later eats somebody else's data.
//
// `keep` lists what survives, and each entry has to earn it:
//   lang     - the language someone reads; wiping it makes the app hostile
//              immediately after a stressful action, and it says nothing about
//              a person that their browser's Accept-Language does not.
//   gps_off  - a privacy *preference*. Resetting it to "on" after an erasure
//              would silently undo a choice to share less.
//   how_seen, start_hint_hidden_until - "I have read the intro" flags.
//   proof_pubkey  - a public key, cached to verify proofs offline.
//   device_anchor - random per-device string for pricing registrations. Keeping
//              it means an erasure does not hand someone a cheap fresh identity;
//              it is not linked to any case (see pow.ts).
// Notably absent: anon_id, token, rejoin_key, offline_queue -- the case itself,
// and doc_consent: the Art. 9 consent to upload documents belonged to the case
// that was erased, so the next case has to be asked again.
const KEEP = ['lang', 'gps_off', 'how_seen', 'start_hint_hidden_until', 'proof_pubkey', 'device_anchor'];

export async function wipeLocal() {
  for (const k of Object.keys(localStorage)) if (!KEEP.includes(k)) localStorage.removeItem(k);
  sessionStorage.clear();   // holds the "unlocked" window
  // Cached API responses are the case's own data: public table, centres list,
  // and anything the shell fetched. Drop the lot; it refills from the network.
  try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* no CacheStorage */ }
}

export function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* http dev or unsupported */ });
  }
}
