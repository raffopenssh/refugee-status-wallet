// Offline queue: check-ins (and alerts) made while offline are stored in
// localStorage and replayed when connectivity returns. Documents are NOT
// queued (too large for localStorage; user retries when online).
// Each queued item keeps its original timestamp in the note so the record
// stays honest about when the check-in actually happened.

export type QueuedItem = {
  path: string;                 // /api/checkin | /api/alert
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

export function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* http dev or unsupported */ });
  }
}
