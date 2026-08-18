// Credentials arrive in the fragment, not the query string.
//
// A rejoin key, an invite key and a share code are the actual secrets of this
// app: a rejoin key plus a PIN opens a case, a share code opens someone's file
// to an NGO. They used to travel as `/?rejoin=KEY`, and a query string is part
// of the URL, which means it was:
//
//   - sent to the server on every load, so it reached any proxy, CDN or crash
//     reporter in front of us and was written into logs we neither see nor can
//     erase when someone asks us to erase their data;
//   - stored by our own service worker, which caches the app shell keyed by full
//     URL -- so the key ended up in Cache Storage on disk;
//   - kept in browser history and in autocomplete, on what is often a shared or
//     borrowed phone;
//   - and leaked sideways: a "help me with this" screenshot or a pasted link in
//     a chat carries a working credential.
//
// A fragment (#...) is never sent to the server. Same link, same QR, same paste,
// but the secret half stops existing outside the device. Everything below is
// about making that switch without breaking the links and printed stickers that
// already exist.
//
// The credentials are read once at startup, before React renders, and the URL is
// rewritten immediately so the address bar and history hold nothing sensitive.

export type Creds = {
  id?: string;       // anonymous ID (not secret, but not the world's business)
  rejoin?: string;   // rejoin key: opens a case together with the PIN
  invite?: string;   // one-time staff sticker key
  share?: string;    // NGO consent code
};

const FIELDS = ['id', 'rejoin', 'invite', 'share'] as const;

function pick(params: URLSearchParams): Creds {
  const out: Creds = {};
  for (const f of FIELDS) {
    const v = params.get(f);
    if (v) out[f] = v;
  }
  return out;
}

// The fragment may be a screen address ("#/mycase/docs"), a credential blob
// ("#?rejoin=KEY"), or both ("#/mycase?rejoin=KEY"). Only the query part of it
// is credentials; the path part stays the route.
function splitHash(hash: string): { route: string; params: URLSearchParams } {
  const h = hash.replace(/^#/, '');
  const q = h.indexOf('?');
  if (q === -1) {
    // A bare "#rejoin=KEY" (hand-typed, or a link shortener that dropped the ?)
    return /=/.test(h) && !h.startsWith('/')
      ? { route: '', params: new URLSearchParams(h) }
      : { route: h, params: new URLSearchParams() };
  }
  return { route: h.slice(0, q), params: new URLSearchParams(h.slice(q + 1)) };
}

// Read once, at module load, before anything renders. Legacy links and printed
// invite stickers carry the credentials in the query string; those must keep
// working forever (a sticker cannot be recalled), so the query is still read --
// and then removed from the URL, which is the part we can still fix.
function read(): Creds {
  const { params: hp } = splitHash(location.hash);
  const fromHash = pick(hp);
  const fromQuery = pick(new URLSearchParams(location.search));
  return { ...fromQuery, ...fromHash }; // the fragment wins where both exist
}

export const creds: Creds = read();

// Whether anything sensitive came in via the query string (i.e. was sent to the
// server). Used to tell the person their link is the old kind and to hand them a
// fresh one, rather than silently upgrading and leaving the old QR in circulation.
export const credsCameFromQuery: boolean =
  FIELDS.some(f => new URLSearchParams(location.search).get(f));

// Strip credentials from the visible URL while keeping the screen address. Called
// at startup: history, the address bar and any later screenshot stay clean, and
// a reload cannot re-send a query string we have already consumed.
export function scrubUrl() {
  const { route } = splitHash(location.hash);
  const keep = route ? '#' + route : '';
  history.replaceState(null, '', location.pathname + keep);
}

// Build the links we hand out. The credential goes after the fragment marker, so
// it is not sent when the link is opened.
//   rejoinLink(k) -> https://host/#?rejoin=k
export function credLink(kind: 'rejoin' | 'invite', key: string): string {
  return `${location.origin}/#?${kind}=${encodeURIComponent(key)}`;
}

// A share link additionally names the case, because the NGO's read is authorised
// by (id, code) and they may need the id to talk to their client about it.
export function shareLink(id: string, share: string): string {
  return `${location.origin}/#?id=${encodeURIComponent(id)}&share=${encodeURIComponent(share)}`;
}

export function caseLink(id: string): string {
  return `${location.origin}/#?id=${encodeURIComponent(id)}`;
}
