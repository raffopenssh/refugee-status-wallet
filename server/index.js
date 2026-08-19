import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db, { sha256, appendEvent, createCaseKey, dekFor, readPriv, sealPriv, seal, open,
  withAccess, setAccess, currentAccess, parseAccessNote } from './db.js';
import { signProof, SIGN_PUB_RAW } from './keys.js';
import * as family from './family.js';
import { ipHash, forgetOldSignals, issueChallenge, checkPow, noteAnchor, trustMap, trustOf, scanSybil, COUNTED } from './sybil.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.set('trust proxy', 'loopback'); // vite dev proxy forwards X-Forwarded-For
app.disable('x-powered-by');       // version banners help nobody but a scanner
app.use(express.json({ limit: '8mb' }));

// --- Access context ----------------------------------------------------------
// Every request runs inside one (see withAccess/recordAccess in db.js). It
// carries which credential is opening private data and what kind of read it is,
// and that is what lands in the person's own timeline. Installed as the first
// middleware so no route can run outside it, and defaulting to the *worst*
// interpretation ('operator'): a path that reads a case without saying who it is
// produces a visible entry rather than a silent read. `action` is derived from
// the path so a new endpoint is labelled sensibly without being asked to.
function actionOf(p) {
  if (p.includes('/doc/')) return 'document';
  if (p.startsWith('/api/export') || p.startsWith('/api/me/export')) return 'export';
  if (p.includes('calendar.ics')) return 'calendar';
  if (p.includes('appointment')) return 'appointments';
  return 'case';
}
app.use((req, _res, next) => withAccess({ action: actionOf(req.path) }, next));

// --- Response hardening ------------------------------------------------------
//
// Two headers here do privacy work rather than security work, which is why they
// are set on the API too and not only on the HTML:
//
// `Referrer-Policy: no-referrer` — the app now keeps credentials in the URL
// *fragment* (see web/src/link.ts), and a fragment is never sent as a referrer.
// But printed stickers and links shared before that change still carry
// ?rejoin=/?share= in the query string, and the default referrer policy
// (strict-origin-when-cross-origin) would send the full URL on any same-origin
// navigation and the origin to any third party. `no-referrer` means no request
// this app causes ever states which page it came from — not to us, not to an
// outbound link an adviser clicks from the help tab.
//
// `Content-Security-Policy` on API responses is the cheap half: `default-src
// 'none'` plus `sandbox` makes a JSON body (or a decrypted document, see the
// document route) inert if it is ever opened as a top-level document, which is
// what turns "the server echoes a filename" into "the server executes
// somebody's HTML on our origin", with a case token sitting in localStorage.
//
// The HTML app gets its own, stricter-where-it-can-be policy in
// web/index.html — a static bundle is served by the dev server or by whatever
// serves dist/, not by this process, so it cannot be set here.
app.use((_req, res, next) => {
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  // No API response is ever a page: nothing to load, nothing to run, no forms.
  res.setHeader('Content-Security-Policy',
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox");
  // Private data must not sit in a shared cache in front of us. The public
  // endpoints opt back in below (they are the ones worth caching).
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Permissions-Policy',
    'geolocation=(self), camera=(self), microphone=(), payment=(), usb=(), interest-cohort=()');
  next();
});

// The anonymous read endpoints are the ones journalists hammer and the ones the
// service worker keeps for offline use, so they may be cached — briefly, and
// only these. Everything else stays `no-store` from the middleware above: an
// intermediary holding a copy of a case is exactly the leak this app is about.
// Matched on the path prefix, so /api/public/RS-... and the .csv exports are
// included and /api/case/... can never be, whatever is added later.
const PUBLIC_CACHEABLE = ['/api/public', '/api/stats', '/api/centers', '/api/integrity',
  '/api/audit', '/api/erasure', '/api/legalaid', '/api/proof-key'];
app.use((req, res, next) => {
  if ((req.method === 'GET' || req.method === 'HEAD') && PUBLIC_CACHEABLE.some(p => req.path === p || req.path.startsWith(p + '/') || req.path.startsWith(p + '.'))) {
    res.setHeader('Cache-Control', 'public, max-age=60');
  }
  next();
});

// --- /api/me/... : the same private endpoints, with no ID in the URL ---------
//
// We write no access log of our own (Datenschutz 3.4), but that promise only
// covers this process. Any reverse proxy, CDN, TLS terminator or crash reporter
// in front of it logs request lines by default, and the request line contained
// the anonymous ID: /api/case/RS-XXXX-XXXX. Anyone holding those logs could
// reconstruct which case was read, from where and how often, without ever
// touching our encrypted database.
//
// So the private routes get an alias with no ID in it. The token in the header
// already says which case (see auth), the ID in the path was never doing any
// security work, and headers do not appear in access logs. This rewrites onto
// the existing handlers rather than registering second copies, so the two
// spellings cannot drift apart: /api/me/case IS /api/case/<the token's case>.
//
// The old paths stay: a cached PWA build still calls them, and an NGO with a
// share code has no owner token to resolve, so its URL must carry the ID.
app.use((req, _res, next) => {
  const m = /^\/api\/me(\/.*)?$/.exec(req.path);
  if (!m) return next();
  const token = req.headers['x-case-token'];
  if (!token) return next();
  const row = db.prepare('SELECT anon_id FROM cases WHERE token_hash=?').get(sha256(String(token)));
  if (!row) return next();
  const seg = (m[1] || '').replace(/^\//, '');
  const [head, ...tail] = seg ? seg.split('/') : ['case'];
  // /api/me/case -> /api/case/:id ; /api/me/case/doc/3 -> /api/case/:id/doc/3
  const target = `/api/${head}/${encodeURIComponent(row.anon_id)}${tail.length ? '/' + tail.join('/') : ''}`;
  const q = req.url.indexOf('?');
  req.url = target + (q === -1 ? '' : req.url.slice(q));
  next();
});

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no confusable chars
function randId(groups = 2, len = 4, prefix = 'RS') {
  const g = [];
  for (let i = 0; i < groups; i++) {
    let s = '';
    for (let j = 0; j < len; j++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
    g.push(s);
  }
  return `${prefix}-${g.join('-')}`;
}

// Owner auth. The token is the credential; the anonymous ID is not a secret.
//
// The ID may be supplied in the path (older clients) or the body, but a token on
// its own is enough to find the case -- which is what lets the private endpoints
// be addressed as /api/me/... with no ID in the URL at all. That matters because
// this app writes no access log, yet every reverse proxy and CDN in front of it
// logs URLs by default: a path is the one part of a request that leaks whether
// we cooperate or not. A header does not appear in those logs, so "which case"
// stops being a fact the infrastructure records.
function auth(req) {
  const token = req.headers['x-case-token'] || req.body?.token || req.query?.token;
  if (!token) return null;
  const token_hash = sha256(String(token));
  const anon_id = req.params.anonId || req.body?.anon_id;
  // Proving ownership is what makes a read *not* third-party access, so the
  // access context is narrowed here, at the only place that can prove it.
  const ok = (row) => { if (row) setAccess({ via: 'owner', key_ref: null }); return row ? row.anon_id : null; };
  if (anon_id) {
    const row = db.prepare('SELECT anon_id FROM cases WHERE anon_id=? AND token_hash=?')
      .get(anon_id, token_hash);
    return ok(row);
  }
  const row = db.prepare('SELECT anon_id FROM cases WHERE token_hash=?').get(token_hash);
  return ok(row);
}

// An erased case is a tombstone, not an account.
//
// Erasure destroys the per-case key, so anything written afterwards would have
// its private half silently thrown away -- the person types a note, gets a 200,
// and the note goes nowhere. Worse, the write still moves the case's public
// status and last-seen, so an erased case could be made to look alive again, and
// a device replaying its offline queue after an erasure would do exactly that
// without anyone intending it.
//
// So writes stop here, with 410 Gone: the case existed, it is finished, and that
// is not a transient error the client should retry. The offline queue drops 4xx
// items by design, so a stale queue drains instead of resurrecting a case.
// Reads are deliberately still allowed: the person must be able to see their own
// tombstone, the erasure receipt and the chain that still verifies.
function erased(anon_id) {
  return !!db.prepare('SELECT erased FROM cases WHERE anon_id=?').get(anon_id)?.erased;
}

// Enforced as middleware rather than a check inside each handler, because there
// are two dozen write routes and "we added an endpoint and forgot the guard" is
// the failure this has to survive. Anything that is not a GET, is authenticated
// as the owner, and belongs to an erased case, stops here.
//
// /api/erase itself is exempt so re-erasing stays idempotent (the client may
// retry, and a person pressing it twice should not get an error).
const WRITE_EXEMPT = new Set(['/api/erase']);

function blockWritesToErasedCases(req, res, next) {
  if (req.method === 'GET' || !req.path.startsWith('/api/')) return next();
  if (WRITE_EXEMPT.has(req.path)) return next();
  const anon_id = auth(req);
  if (anon_id && erased(anon_id)) {
    return res.status(410).json({ error: 'this case was erased; it cannot be written to again', code: 'case_erased' });
  }
  next();
}

app.use(blockWritesToErasedCases);

// --- Staff auth: bearer keys for govt/NGO endpoints (invite batches) ---
// Keys are random, shown once, stored only as sha256. On first start a
// bootstrap key is generated and written to server/staff-bootstrap.key
// (mode 600) so the operator can hand it to the first organisation.
function ensureBootstrapStaffKey() {
  const n = db.prepare('SELECT COUNT(*) c FROM staff_keys').get().c;
  if (n) return;
  const key = 'STAFF-' + crypto.randomBytes(18).toString('base64url');
  db.prepare('INSERT INTO staff_keys (key_hash, label, created_at) VALUES (?,?,?)')
    .run(sha256(key), 'bootstrap', new Date().toISOString());
  // write next to the DB file (not __dirname) so test runs with RS_DB in a
  // tmpdir never clobber the production bootstrap key
  const f = path.join(path.dirname(process.env.RS_DB || path.join(__dirname, 'x')), 'staff-bootstrap.key');
  fs.writeFileSync(f, key + '\n', { mode: 0o600 });
  console.log(`staff bootstrap key written to ${f}`);
}
ensureBootstrapStaffKey();

// --- One-time migration: pull legacy document blobs under the case DEK -------
// Old rows were either plaintext or 'RSE1' (a deterministic per-case subkey,
// which could never be shredded because it can always be re-derived from the
// master key). Re-sealing them as 'RSE2' under the case's wrapped DEK is what
// brings documents uploaded before this change into the erasure guarantee.
// The hash chain covers doc_name, never doc_blob, so rewriting the blob does
// not touch tamper evidence. Idempotent.
function migrateLegacyBlobs() {
  const rows = db.prepare(
    "SELECT seq, anon_id, ts, doc_blob FROM events WHERE kind='document' AND doc_blob IS NOT NULL").all();
  let n = 0;
  const upd = db.prepare('UPDATE events SET doc_blob=? WHERE seq=?');
  for (const r of rows) {
    if (r.doc_blob.length >= 4 && r.doc_blob.subarray(0, 4).toString() === 'RSE2') continue;
    const dek = dekFor(r.anon_id) || createCaseKey(r.anon_id);
    const plain = open(dek, r.doc_blob, null, r.anon_id); // handles RSE1 + plaintext
    if (!plain) continue;                                 // already erased: leave it dead
    upd.run(seal(dek, plain, `${r.anon_id}|${r.ts}|doc`), r.seq);
    n++;
  }
  if (n) console.log(`re-sealed ${n} legacy document blob(s) under per-case keys`);
}
// Wrapped as a 'write' access: these run at startup, they move ciphertext
// between formats rather than showing anything to anybody, and an entry in every
// person's timeline saying their case was read on every deploy would be both
// untrue and deafening.
withAccess({ via: 'write' }, migrateLegacyBlobs);

// --- One-time migration: seal legacy plaintext GPS and notes ------------------
// Rows written before sealed events kept lat/lon/note/doc_name in plain columns.
// The privacy notice says private content is encrypted at rest and that erasure
// destroys a key rather than blanking a field; for those rows neither was true,
// so the claim had to be made true rather than qualified with "except older
// entries".
//
// The private values move into `priv` under the case DEK and the columns are
// cleared. The row KEEPS payload_v = 1: its hash was computed over the plaintext
// values, so the v1 recipe stays its verification recipe and the chain is not
// rewritten. The data itself is unchanged and still readable by the owner; only
// where it lives changes. Idempotent.
function sealLegacyPlaintext() {
  const rows = db.prepare(`SELECT seq, anon_id, ts, lat, lon, note, doc_name, doc_mime, doc_type
    FROM events WHERE priv IS NULL AND COALESCE(redacted,0)=0
      AND (lat IS NOT NULL OR lon IS NOT NULL OR note IS NOT NULL OR doc_name IS NOT NULL)`).all();
  if (!rows.length) return;
  const upd = db.prepare(`UPDATE events SET priv=?, priv_salt=?, priv_commit=?,
      lat=NULL, lon=NULL, note=NULL, doc_name=NULL, doc_mime=NULL, doc_type=NULL
    WHERE seq=?`);
  let n = 0;
  db.transaction(() => {
    for (const r of rows) {
      const dek = dekFor(r.anon_id) || createCaseKey(r.anon_id);
      const s = sealPriv(dek, r, r.anon_id, r.ts);
      upd.run(s.priv, s.priv_salt, s.priv_commit, r.seq);
      n++;
    }
  })();
  console.log(`sealed ${n} legacy plaintext event field(s) under per-case keys`);
}
withAccess({ via: 'write' }, sealLegacyPlaintext);

function staffAuth(req) {
  const k = req.headers['x-staff-key'] || req.query?.staff;
  if (!k) return null;
  return db.prepare('SELECT id, label FROM staff_keys WHERE key_hash=? AND revoked=0')
    .get(sha256(String(k))) || null;
}

// Staff key management: an existing staff key can mint further keys for other
// organisations (delegation) and revoke keys. Nothing here touches case data.
app.post('/api/staff/keys', (req, res) => {
  const s = staffAuth(req);
  if (!s) return res.status(401).json({ error: 'staff key required', code: 'staff_key_required' });
  const label = String(req.body?.label || '').slice(0, 120);
  if (!label) return res.status(400).json({ error: 'label required', code: 'label_required' });
  const key = 'STAFF-' + crypto.randomBytes(18).toString('base64url');
  db.prepare('INSERT INTO staff_keys (key_hash, label, created_at) VALUES (?,?,?)')
    .run(sha256(key), label, new Date().toISOString());
  res.json({ key, label });
});
app.get('/api/staff/keys', (req, res) => {
  const s = staffAuth(req);
  if (!s) return res.status(401).json({ error: 'staff key required', code: 'staff_key_required' });
  res.json(db.prepare('SELECT id, label, created_at, revoked FROM staff_keys ORDER BY id').all());
});
app.post('/api/staff/keys/revoke', (req, res) => {
  const s = staffAuth(req);
  if (!s) return res.status(401).json({ error: 'staff key required', code: 'staff_key_required' });
  const id = Number(req.body?.id);
  if (id === s.id) return res.status(400).json({ error: 'cannot revoke the key you are using', code: 'cannot_revoke_the_key_you_are_using' });
  const r = db.prepare('UPDATE staff_keys SET revoked=1 WHERE id=?').run(id);
  if (!r.changes) return res.status(404).json({ error: 'unknown key id', code: 'unknown_key_id' });
  res.json({ ok: true });
});

// --- PIN hashing: scrypt with per-case salt (short numeric PINs must never sit in a
// fast-hash rainbow table; scrypt N=16384 makes offline guessing expensive) ---
function hashPin(pin, salt = crypto.randomBytes(16).toString('hex')) {
  const h = crypto.scryptSync(String(pin), salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `${salt}:${h}`;
}
function verifyPin(pin, stored) {
  if (!stored) return false;
  const [salt, h] = stored.split(':');
  const cand = crypto.scryptSync(String(pin), salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(cand, 'hex'));
}
const newPin = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

// --- Registration: returns anon id + one-time-shown secret token ---
// Rate-limited per network: registering is cheap for a person, expensive for a
// spammer. The counter is keyed by the same peppered, expiring IP hash the rest
// of the system uses — "we store no plaintext IP addresses" has to hold for the
// in-memory structures too, not only for the database.
const regHits = new Map(); // ip hash -> [timestamps]
const REG_LIMIT = Number(process.env.RS_REG_LIMIT) || 5;
function rateLimited(ip, max = REG_LIMIT, windowMs = 3600_000, store = regHits) {
  const key = ipHash(ip);
  const now = Date.now();
  const hits = (store.get(key) || []).filter(t => now - t < windowMs);
  if (hits.length >= max) { store.set(key, hits); return true; }
  hits.push(now); store.set(key, hits);
  if (store.size > 10000) store.clear(); // crude memory bound
  return false;
}
// --- Anti-sybil: proof of work ---
// A client asks for a challenge, burns CPU, and posts the nonce with the
// registration. Cost is trivial for one person and prohibitive for someone
// mass-producing cases out of boredom; difficulty rises per network per day.
// The device anchor is a random string the browser stores about itself. It is
// read from a header so it never lands in a URL or an access log, and it is
// optional: a client that sends nothing simply gets the network-only price.
const anchorOf = req => req.headers['x-device'] || req.body?.device || null;

// --- Test mode ---------------------------------------------------------------
// RS_DEMO=1 marks every case this instance creates as a test record (see the
// `demo` column in db.js). The alpha runs with it on: the public table is
// mostly us and seed.js, and a register that does not say so is asking readers
// to take fiction for evidence. It is a per-instance flag, not a per-request
// one — a client cannot claim its own case is real, or pretend a real one is a
// test.
const DEMO = process.env.RS_DEMO === '1' ? 1 : 0;
app.get('/api/pow', (req, res) => res.json(issueChallenge(req.ip, anchorOf(req))));

app.post('/api/register', (req, res) => {
  if (rateLimited(req.ip)) return res.status(429).json({ error: 'too many registrations, try again later', code: 'too_many_registrations_try_again_later' });
  const pow = checkPow(req.body?.challenge, req.body?.nonce);
  if (!pow.ok) return res.status(400).json({ error: pow.error, code: pow.code, need_pow: true });
  const anon_id = randId();
  const token = crypto.randomBytes(24).toString('base64url');
  // rejoin key: goes into the personal link / QR code. Alone it is useless —
  // it must be combined with the 6-digit PIN to recover the case.
  const rejoin_key = crypto.randomBytes(12).toString('base64url');
  const pin = /^\d{6}$/.test(String(req.body?.pin || '')) ? String(req.body.pin) : newPin();
  const created_at = new Date().toISOString();
  db.prepare(`INSERT INTO cases (anon_id, token_hash, created_at, pin_hash, rejoin_hash, origin, ip_hash, pow_bits, demo)
    VALUES (?,?,?,?,?,'self',?,?,?)`)
    .run(anon_id, sha256(token), created_at, hashPin(pin), sha256(rejoin_key), ipHash(req.ip), pow.bits, DEMO);
  // Counted against the device, not stored beside the case: the next case from
  // this browser costs more, and nothing links the two.
  noteAnchor(anchorOf(req));
  createCaseKey(anon_id);   // must exist before the first event is sealed
  appendEvent({ anon_id, kind: 'registered', status: 'unknown', note: null });
  res.json({ anon_id, token, pin, rejoin_key, created_at, trust: 'new' });
});

// --- Pre-printed invite batches (govt/NGO): one-time first-login QR codes ---
// Staff prints stickers before anyone arrives; each sticker holds a link
// /?invite=KEY. The key is inert until a person claims it (choosing a PIN);
// claiming creates the case and the SAME printed QR becomes their personal
// rejoin QR (rejoin_hash = sha256(key)) — one sticker for the whole lifecycle.
// Server stores only hashes and never links a batch row to an anon_id.
const batchHits = new Map();
app.post('/api/invites', (req, res) => {
  const staff = staffAuth(req);
  if (!staff) return res.status(401).json({ error: 'staff key required', code: 'staff_key_required' });
  if (rateLimited(req.ip, 10, 3600_000, batchHits)) return res.status(429).json({ error: 'too many batches, try again later', code: 'too_many_batches_try_again_later' });
  const count = Math.min(Math.max(Number(req.body?.count) || 20, 1), 200);
  const label = String(req.body?.label || '').slice(0, 120) || null;
  const batch_id = randId(2, 4, 'BATCH');
  const created_at = new Date().toISOString();
  const ins = db.prepare('INSERT INTO invites (key_hash, batch_id, label, created_at, idx) VALUES (?,?,?,?,?)');
  const keys = [];
  const tx = db.transaction(() => {
    for (let i = 0; i < count; i++) {
      const key = crypto.randomBytes(12).toString('base64url');
      ins.run(sha256(key), batch_id, label, created_at, i + 1);
      keys.push(key);
    }
  });
  tx();
  res.json({ batch_id, label, created_at, keys });
});

// Batch status: per-sticker used/unused. The batch_id is a bearer capability the
// printer kept. Privacy: claim time is truncated to the DAY — exact timestamps
// would let a printer correlate with public registration times and link a
// sticker to a case. Day granularity + no anon_id keeps stickers unlinkable.
app.get('/api/invites/:batchId', (req, res) => {
  const rows = db.prepare(`SELECT idx, label, created_at, claimed_at FROM invites
    WHERE batch_id=? ORDER BY idx`).all(req.params.batchId);
  if (!rows.length) return res.status(404).json({ error: 'unknown batch', code: 'unknown_batch' });
  res.json({
    batch_id: req.params.batchId,
    label: rows[0].label,
    created_at: rows[0].created_at,
    total: rows.length,
    claimed: rows.filter(r => r.claimed_at).length,
    stickers: rows.map(r => ({ idx: r.idx, used: !!r.claimed_at, used_day: r.claimed_at ? r.claimed_at.slice(0, 10) : null })),
  });
});

// Check an invite key without consuming it (frontend shows claim vs rejoin UI).
app.get('/api/invite/:key', (req, res) => {
  const row = db.prepare('SELECT claimed_at FROM invites WHERE key_hash=?').get(sha256(req.params.key));
  if (!row) return res.status(404).json({ error: 'unknown invite', code: 'unknown_invite' });
  res.json({ claimed: !!row.claimed_at });
});

// Claim: invite key + chosen PIN -> new case. The printed QR stays the rejoin QR.
app.post('/api/invite/claim', (req, res) => {
  const { key, pin: rawPin } = req.body || {};
  if (!key) return res.status(400).json({ error: 'key required', code: 'key_required' });
  const kh = sha256(String(key));
  const inv = db.prepare('SELECT claimed_at FROM invites WHERE key_hash=?').get(kh);
  if (!inv) return res.status(404).json({ error: 'unknown invite', code: 'unknown_invite' });
  if (inv.claimed_at) return res.status(409).json({ error: 'invite already used', code: 'invite_already_used' });
  if (rateLimited(req.ip)) return res.status(429).json({ error: 'too many registrations, try again later', code: 'too_many_registrations_try_again_later' });
  const anon_id = randId();
  const token = crypto.randomBytes(24).toString('base64url');
  const pin = /^\d{6}$/.test(String(rawPin || '')) ? String(rawPin) : newPin();
  const created_at = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare('UPDATE invites SET claimed_at=? WHERE key_hash=? AND claimed_at IS NULL').run(created_at, kh);
    // origin 'invite': a staff member physically handed over this sticker, so
    // the case starts fully trusted and is never touched by the sybil scan.
    db.prepare(`INSERT INTO cases (anon_id, token_hash, created_at, pin_hash, rejoin_hash, origin, ip_hash, demo)
      VALUES (?,?,?,?,?,'invite',?,?)`)
      .run(anon_id, sha256(token), created_at, hashPin(pin), kh, ipHash(req.ip), DEMO);
  });
  tx();
  createCaseKey(anon_id);
  appendEvent({ anon_id, kind: 'registered', status: 'unknown', note: 'via pre-printed invite' });
  res.json({ anon_id, token, pin, rejoin_key: key, created_at, trust: 'verified' });
});

// --- Rejoin: personal link/QR (rejoin key) + 6-digit PIN -> fresh session token.
// The old token stays valid (other devices keep working); we never store PINs
// or keys in plain. 5 wrong PINs lock the rejoin path for 15 minutes.
const pinFails = new Map(); // rejoin_hash -> { n, until }
const joinHits = new Map(); // anon_id -> family join attempts
app.post('/api/rejoin', (req, res) => {
  const { key, pin } = req.body || {};
  if (!key || !/^\d{5,6}$/.test(String(pin || ''))) return res.status(400).json({ error: 'key and 6-digit pin required', code: 'key_and_6_digit_pin_required' });
  const rh = sha256(String(key));
  const f = pinFails.get(rh);
  if (f && f.n >= 5 && Date.now() < f.until) return res.status(429).json({ error: 'locked', code: 'locked', retry_after_s: Math.ceil((f.until - Date.now()) / 1000) });
  const row = db.prepare('SELECT anon_id, pin_hash FROM cases WHERE rejoin_hash=?').get(rh);
  if (!row || !verifyPin(pin, row.pin_hash)) {
    const cur = pinFails.get(rh) || { n: 0, until: 0 };
    cur.n += 1; cur.until = Date.now() + 15 * 60_000;
    pinFails.set(rh, cur);
    return res.status(401).json({ error: 'wrong pin or link', code: 'wrong_pin_or_link', attempts_left: Math.max(0, 5 - cur.n) });
  }
  pinFails.delete(rh);
  const token = crypto.randomBytes(24).toString('base64url');
  db.prepare('UPDATE cases SET token_hash=? WHERE anon_id=?').run(sha256(token), row.anon_id);
  appendEvent({ anon_id: row.anon_id, kind: 'rejoin', note: 'case reopened via personal link + PIN' });
  res.json({ anon_id: row.anon_id, token });
});

// --- Unlock: the case stored on this device is opened with the PIN ---
// The token in the browser alone must not reveal a case: a phone is often
// borrowed, shared or taken away. Same PIN and lockout policy as rejoin, so
// "My case" behaves exactly as the start hint promises (device/QR + PIN).
app.post('/api/unlock', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const k = 'unlock:' + anon_id;
  const f = pinFails.get(k);
  if (f && f.n >= 5 && Date.now() < f.until) return res.status(429).json({ error: 'locked', code: 'locked', retry_after_s: Math.ceil((f.until - Date.now()) / 1000) });
  const row = db.prepare('SELECT pin_hash FROM cases WHERE anon_id=?').get(anon_id);
  // Cases created before PINs existed have no pin_hash: they stay openable and
  // the UI nudges the owner to set one.
  if (!row?.pin_hash) return res.json({ ok: true, no_pin: true, trust: trustOf(anon_id) });
  if (!verifyPin(String(req.body?.pin || ''), row.pin_hash)) {
    const cur = pinFails.get(k) || { n: 0, until: 0 };
    cur.n += 1; cur.until = Date.now() + 15 * 60_000;
    pinFails.set(k, cur);
    return res.status(401).json({ error: 'wrong pin', code: 'wrong_pin', attempts_left: Math.max(0, 5 - cur.n) });
  }
  pinFails.delete(k);
  res.json({ ok: true, trust: trustOf(anon_id) });
});

// --- Owner changes PIN, optionally also getting a fresh rejoin link ---
// Default keeps the existing link/QR valid: people keep a screenshot or a
// printed sticker, and changing a PIN must not silently invalidate it.
// Pass { new_link: true } to rotate the link too (lost/stolen screenshot).
app.post('/api/pin', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const pin = /^\d{6}$/.test(String(req.body?.pin || '')) ? String(req.body.pin) : newPin();
  if (req.body?.new_link === true) {
    const rejoin_key = crypto.randomBytes(12).toString('base64url');
    db.prepare('UPDATE cases SET pin_hash=?, rejoin_hash=? WHERE anon_id=?')
      .run(hashPin(pin), sha256(rejoin_key), anon_id);
    appendEvent({ anon_id, kind: 'pin_changed', note: 'PIN and rejoin link renewed' });
    return res.json({ pin, rejoin_key });
  }
  db.prepare('UPDATE cases SET pin_hash=? WHERE anon_id=?').run(hashPin(pin), anon_id);
  appendEvent({ anon_id, kind: 'pin_changed', note: 'PIN changed (link unchanged)' });
  res.json({ pin });
});

// --- Check-in: timestamp + GPS + optional center + status + note ---
app.post('/api/checkin', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const { status, center_id, note } = req.body;
  // A check-in stores no coordinates. The facility is worked out on the device
  // (web/src/geo.ts) from a position that never leaves it, and the facility is
  // what the record needs: "which place, on which day".
  //
  // Any lat/lon in the body is DISCARDED rather than stored. Older bundles and
  // check-ins queued offline by a previous version still send them, and the
  // honest thing to do with data we have promised not to keep is to drop it at
  // the door -- not to keep it because a client was out of date. Nothing is
  // rejected: the check-in itself is far more important than this argument.
  const r = appendEvent({
    anon_id, kind: 'checkin', status, center_id, note,
    lat: null, lon: null,
  });
  res.json({ ok: true, ...r });
});

// --- Document upload (base64 JSON, kept private) ---
// Documents are official letters about the case (Bescheide), NOT identity papers.
const DOC_TYPES = ['bescheid', 'ladung', 'verfahrensanordnung', 'zustellung', 'karte', 'sonstiges'];
// crude filename classifier as a fallback when the client sends no type
function classifyDoc(name = '') {
  const n = name.toLowerCase();
  if (/bescheid|decision|entscheid/.test(n)) return 'bescheid';
  if (/ladung|summon|termin|interview/.test(n)) return 'ladung';
  if (/verfahrensanordnung|anordnung|order/.test(n)) return 'verfahrensanordnung';
  if (/zustell|rsa|rsb|delivery/.test(n)) return 'zustellung';
  if (/karte|card|ausweis/.test(n)) return 'karte';
  return 'sonstiges';
}
app.post('/api/document', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const { name, mime, data, doc_type } = req.body;
  if (!name || !data) return res.status(400).json({ error: 'name and data required', code: 'name_and_data_required' });
  const blob = Buffer.from(data, 'base64');
  if (blob.length > 5 * 1024 * 1024) return res.status(413).json({ error: 'max 5MB', code: 'max_5mb' });
  const type = DOC_TYPES.includes(doc_type) ? doc_type : classifyDoc(name);
  // appendEvent seals the bytes and the file name under the case DEK
  const r = appendEvent({ anon_id, kind: 'document', doc_name: name, doc_mime: mime, doc_blob: blob, doc_type: type });
  res.json({ ok: true, doc_type: type, ...r });
});

// --- Consent: refugee generates a share code for an NGO (default 30 days) ---
app.post('/api/consent', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const code = randId(2, 4, 'SHARE');
  // The public name of this key. It is what the timeline shows when the code is
  // used, so the person can tell "my lawyer" from "the counselling service"
  // without the code itself ever being displayed again: a code is a credential,
  // a reference is a label, and only one of the two belongs on a screen someone
  // might photograph or hand around.
  const key_ref = randId(1, 4, 'K');
  const created_at = new Date().toISOString();
  const days = Math.min(Number(req.body?.days) || 30, 365);
  const expires_at = new Date(Date.now() + days * 864e5).toISOString();
  db.prepare('INSERT INTO consents (code, anon_id, created_at, expires_at, key_ref) VALUES (?,?,?,?,?)')
    .run(code, anon_id, created_at, expires_at, key_ref);
  appendEvent({ anon_id, kind: 'consent', note: `share code ${key_ref} issued, expires ${expires_at}` });
  res.json({ code, key_ref, expires_at });
});

// --- Public table: anonymous, aggregated only ---
// Each row carries a trust tier (see server/sybil.js). Flagged cases (detected
// mass creation) are hidden unless ?include=flagged, and 'new' cases are shown
// but marked, so nobody can quietly inflate the record.
app.get('/api/public', (req, res) => {
  const rows = db.prepare(`
    SELECT c.anon_id, c.created_at, c.demo,
      (SELECT status FROM events e WHERE e.anon_id=c.anon_id AND e.status IS NOT NULL ORDER BY seq DESC LIMIT 1) AS status,
      (SELECT ts FROM events e WHERE e.anon_id=c.anon_id AND kind NOT IN ('access') ORDER BY seq DESC LIMIT 1) AS last_seen,
      (SELECT COUNT(*) FROM events e WHERE e.anon_id=c.anon_id AND kind='checkin') AS checkins,
      (SELECT ct.name FROM events e JOIN centers ct ON ct.id=e.center_id
         WHERE e.anon_id=c.anon_id AND e.center_id IS NOT NULL ORDER BY seq DESC LIMIT 1) AS center,
      (SELECT ct.type FROM events e JOIN centers ct ON ct.id=e.center_id
         WHERE e.anon_id=c.anon_id AND e.center_id IS NOT NULL ORDER BY seq DESC LIMIT 1) AS center_type
    FROM cases c ORDER BY c.created_at DESC LIMIT 500`).all();
  const now = Date.now();
  const acts = db.prepare(`SELECT anon_id, ts, status, kind FROM events WHERE kind IN ('checkin','registered') ORDER BY ts`).all();
  const byId = {};
  for (const a of acts) (byId[a.anon_id] ||= []).push(a);
  const trust = trustMap();
  const includeFlagged = String(req.query.include || '') === 'flagged';
  res.json(rows.map(r => {
    const evs = byId[r.anon_id] || [];
    // days held: total time the case reported 'detention', from each detention
    // event until the next status-bearing event (or now if still detained)
    let heldMs = 0;
    const statusEvs = evs.filter(e => e.status);
    for (let i = 0; i < statusEvs.length; i++) {
      if (statusEvs[i].status !== 'detention') continue;
      const from = Date.parse(statusEvs[i].ts);
      let to = now;
      for (let k = i + 1; k < statusEvs.length; k++) {
        if (statusEvs[k].status !== 'detention') { to = Date.parse(statusEvs[k].ts); break; }
      }
      // skip forward over consecutive detention events (counted via `to` search)
      while (i + 1 < statusEvs.length && statusEvs[i + 1].status === 'detention') i++;
      heldMs += Math.max(0, to - from);
    }
    return {
      ...r,
      trust: trust.get(r.anon_id) || 'new',
      days_in_system: Math.floor((now - Date.parse(r.created_at)) / 864e5),
      days_held: Math.round(heldMs / 864e5),
      activity: evs.map(e => [e.ts, e.status || e.kind]),
    };
  }).filter(r => includeFlagged || r.trust !== 'flagged'));
});

// --- Public per-case timeline: no GPS, notes, or documents ---
app.get('/api/public/:anonId', (req, res) => {
  const events = db.prepare(`
    SELECT e.ts, e.kind, e.status, ct.name AS center
    FROM events e LEFT JOIN centers ct ON ct.id=e.center_id
    WHERE e.anon_id=? AND e.kind != 'access' ORDER BY e.seq`).all(req.params.anonId);
  if (!events.length) return res.status(404).json({ error: 'unknown id', code: 'unknown_id' });
  const c = db.prepare('SELECT demo FROM cases WHERE anon_id=?').get(req.params.anonId);
  res.json({ anon_id: req.params.anonId, demo: c?.demo ? 1 : 0, events });
});

// --- Centres -----------------------------------------------------------------
// Where a position may still be sent, and why.
//
// A check-in sends none: the device names the facility itself. Two endpoints
// below are the deliberate exception, and both are the same kind of act -- the
// person is putting a PLACE on a public map, not filing their own whereabouts:
//
//   POST /api/centers/propose  a facility we do not know yet. Someone is held
//     somewhere that is not in the register (a new container camp, a police
//     building used as one), and without this the app can only offer them
//     "unknown". The coordinates they send become a public row, described to
//     everyone -- so this is publication, chosen, not tracking.
//
//   POST /api/centers/:id/confirm  vouching that a proposed facility is real and
//     is where it claims to be. Here the server must check the position itself:
//     if it took the client's word, one person could confirm a camp from the
//     other side of the country and the register would be worth nothing.
//
// Both round to ~110 m first (coarse), which the 900 m match radius absorbs
// completely: what the sender has is not the facility's address, it is where they
// were standing when they typed, and that may be where they sleep. Neither
// position is stored against the person: propose keeps it on the facility row,
// confirm keeps only sha256(center|case) to stop double voting.
//
// Listing supports ?lat=&lon= for older clients; the current app never uses it.
const R_EARTH = 6371000;
function distM(a, b, c, d) {
  const rad = x => (x * Math.PI) / 180;
  const dLat = rad(c - a), dLon = rad(d - b);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h))));
}
// A reception centre is a compound, and phone GPS indoors is bad: 900 m is close
// enough to say "you are probably here", far enough to survive a concrete roof.
const MATCH_M = 900;
const CENTER_TYPES = ['reception', 'detention', 'federal_care', 'private', 'other'];
// How many independent people from the same spot make a proposed centre real
// without staff involvement.
const CONFIRMS_NEEDED = Number(process.env.RS_CENTER_CONFIRMS ?? 3);

// The list every client downloads and matches against locally. `all` keeps the
// rejected rows for the review tool and for internal lookups (a check-in may
// already reference one); everything user-facing gets them filtered out, or a
// facility staff explicitly rejected would stay pickable forever.
function listCenters(lat, lon, all = false) {
  const rows = db.prepare('SELECT * FROM centers ORDER BY country, type, name').all()
    .filter(r => all || r.status !== 'rejected');
  const conf = db.prepare('SELECT center_id, COUNT(*) n FROM center_confirmations GROUP BY center_id').all();
  const cmap = new Map(conf.map(r => [r.center_id, r.n]));
  const out = rows.map(r => ({
    ...r,
    confirmations: cmap.get(r.id) || 0,
    distance_m: lat != null && r.lat != null ? distM(lat, lon, r.lat, r.lon) : null,
  }));
  if (lat != null) out.sort((a, b) => (a.distance_m ?? 1e12) - (b.distance_m ?? 1e12));
  return out;
}

app.get('/api/centers', (req, res) => {
  const lat = req.query.lat != null && req.query.lat !== '' ? Number(req.query.lat) : null;
  const lon = req.query.lon != null && req.query.lon !== '' ? Number(req.query.lon) : null;
  const ok = Number.isFinite(lat) && Number.isFinite(lon);
  const rows = listCenters(ok ? lat : null, ok ? lon : null);
  const near = ok ? rows.filter(r => r.distance_m != null && r.distance_m <= MATCH_M) : [];
  res.json(rows.map(r => ({ ...r, near: near.includes(r) })));
});

// Round any position we are given to ~110 m before it is compared or stored.
// The client already rounds (web/src/geo.ts), but a server that *accepts*
// metre-precise coordinates stores them the moment anything sends them: an old
// cached build, a queued offline check-in written by the previous version, or
// plain curl. Precision we refuse to accept cannot leak later.
function coarse(v) {
  return Number.isFinite(v) ? Math.round(v * 1e3) / 1e3 : v;
}

// Deprecated: facility matching now happens on the device, which is the only
// place a position cannot leak from. It stays for clients still running the
// previous bundle (a PWA can be cached for weeks) and for the offline queue.
//
// Coordinates in a query string are the problem this endpoint had: URLs are the
// most-logged thing in any stack -- proxy logs, error reporters, browser history
// -- so a fix could survive in places we neither control nor can erase, even for
// somebody who had switched GPS off for their record. Two mitigations, since the
// route cannot vanish yet: the position is rounded before use, and the response
// tells a cached client to stop calling.
app.get('/api/centers/near', (req, res) => {
  const lat = coarse(Number(req.query.lat)), lon = coarse(Number(req.query.lon));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return res.status(400).json({ error: 'lat and lon required', code: 'lat_and_lon_required' });
  const rows = listCenters(lat, lon).filter(r => r.distance_m != null);
  const near = rows.filter(r => r.distance_m <= MATCH_M);
  res.set('Deprecation', 'true');
  res.set('Cache-Control', 'no-store');
  res.json({
    match: near[0] || null,
    near: near.slice(0, 5),
    nearest: rows.slice(0, 5),
    match_radius_m: MATCH_M,
    confirms_needed: CONFIRMS_NEEDED,
    deprecated: 'Matching is done on the device now; this endpoint exists only for older clients and does not need to be called. GET /api/centers returns the whole list (~6 KB).',
  });
});

// Propose a facility that is not in the list yet (owner token required, so a
// drive-by cannot pollute the register). The entry is immediately usable for
// check-ins but stays marked 'proposed' until staff approve it or
// RS_CENTER_CONFIRMS people confirm it from the same place.
app.post('/api/centers/propose', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const name = String(req.body?.name || '').trim().slice(0, 120);
  if (name.length < 3) return res.status(400).json({ error: 'name required', code: 'name_required' });
  const type = CENTER_TYPES.includes(req.body?.type) ? req.body.type : 'other';
  const country = String(req.body?.country || 'AT').toUpperCase().slice(0, 2);
  // A proposed facility's coordinates become a public row, so they are rounded
  // as well: what we have is where the proposer stood, not the facility's
  // address, and it may be where they sleep.
  const lat = coarse(Number(req.body?.lat)), lon = coarse(Number(req.body?.lon));
  const hasGps = Number.isFinite(lat) && Number.isFinite(lon);
  if (!hasGps) return res.status(400).json({ error: 'gps position required to propose a facility', code: 'gps_position_required_to_propose_a_facility' });
  // Don't create near-duplicates: if something with a similar name is already
  // within the match radius, hand that back instead.
  const dup = listCenters(lat, lon).find(r =>
    r.distance_m != null && r.distance_m <= MATCH_M &&
    r.name.toLowerCase().replace(/[^a-z]/g, '').includes(name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 8)));
  if (dup) return res.json({ ...dup, duplicate_of: dup.id });
  // rate limit: 3 proposals per case per day, no more
  const since = new Date(Date.now() - 864e5).toISOString();
  const mine = db.prepare("SELECT COUNT(*) c FROM events WHERE anon_id=? AND kind='center_proposed' AND ts > ?").get(anon_id, since).c;
  if (mine >= 3) return res.status(429).json({ error: 'too many proposals today', code: 'too_many_proposals_today' });

  const info = db.prepare(`INSERT INTO centers (country,name,type,operator,lat,lon,notes,status,created_at)
    VALUES (?,?,?,?,?,?,?, 'proposed', ?)`)
    .run(country, name, type, String(req.body?.operator || '').slice(0, 120) || null, lat, lon,
      String(req.body?.notes || '').slice(0, 300) || null, new Date().toISOString());
  const id = info.lastInsertRowid;
  db.prepare('INSERT OR IGNORE INTO center_confirmations (center_id, voter_hash, ts) VALUES (?,?,?)')
    .run(id, sha256(id + '|' + anon_id), new Date().toISOString());
  // The proposal goes into the proposer's own chain (name only, no coordinates:
  // the chain is publicly auditable).
  appendEvent({ anon_id, kind: 'center_proposed', note: `proposed facility: ${name}` });
  res.json({ ...listCenters(lat, lon).find(r => r.id === id) });
});

// Confirm a proposed facility. Only counts if the confirmer is physically there
// (their GPS must fall inside the match radius) and has not confirmed before.
app.post('/api/centers/:id/confirm', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const c = db.prepare('SELECT * FROM centers WHERE id=?').get(Number(req.params.id));
  if (!c) return res.status(404).json({ error: 'unknown facility', code: 'unknown_facility' });
  const lat = coarse(Number(req.body?.lat)), lon = coarse(Number(req.body?.lon));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return res.status(400).json({ error: 'gps position required', code: 'gps_position_required' });
  if (c.lat == null || distM(lat, lon, c.lat, c.lon) > MATCH_M)
    return res.status(400).json({ error: 'you are not at this facility', code: 'you_are_not_at_this_facility' });
  db.prepare('INSERT OR IGNORE INTO center_confirmations (center_id, voter_hash, ts) VALUES (?,?,?)')
    .run(c.id, sha256(c.id + '|' + anon_id), new Date().toISOString());
  const n = db.prepare('SELECT COUNT(*) c FROM center_confirmations WHERE center_id=?').get(c.id).c;
  if (n >= CONFIRMS_NEEDED && c.status === 'proposed')
    db.prepare("UPDATE centers SET status='confirmed' WHERE id=?").run(c.id);
  res.json({ ok: true, confirmations: n, confirms_needed: CONFIRMS_NEEDED, status: n >= CONFIRMS_NEEDED ? 'confirmed' : c.status });
});

// Staff can confirm or reject a proposal outright.
app.post('/api/centers/:id/review', (req, res) => {
  if (!staffAuth(req)) return res.status(401).json({ error: 'staff key required', code: 'staff_key_required' });
  const id = Number(req.params.id);
  const approve = req.body?.approve !== false;
  const c = db.prepare('SELECT id, status FROM centers WHERE id=?').get(id);
  if (!c) return res.status(404).json({ error: 'unknown facility', code: 'unknown_facility' });
  db.prepare('UPDATE centers SET status=? WHERE id=?').run(approve ? 'confirmed' : 'rejected', id);
  res.json({ ok: true, id, status: approve ? 'confirmed' : 'rejected' });
});

// Share codes can now be typed in by hand (counselling services get them read
// out over the phone), so the endpoint must not double as a guessing oracle:
// wrong codes are counted per network and cut off after 20 per hour.
const shareFails = new Map();
function consentAccess(req, anonId, action) {
  const code = req.headers['x-share-code'] || req.query.share;
  if (!code) return null;
  // Only *failed* attempts are counted, so a lawyer working through a case all
  // afternoon is never locked out, while guessing is.
  const key = ipHash(req.ip);
  const now = Date.now();
  const misses = (shareFails.get(key) || []).filter(t => now - t < 3600_000);
  if (misses.length >= 20) { shareFails.set(key, misses); return null; }
  const c = db.prepare(`SELECT anon_id, code, key_ref FROM consents WHERE code=? AND anon_id=? AND revoked=0
    AND expires_at > ?`).get(String(code), anonId, new Date().toISOString());
  if (!c) {
    misses.push(now); shareFails.set(key, misses);
    if (shareFails.size > 10000) shareFails.clear();
    return null;
  }
  // From here on, this request is a share-code read. The entry in the person's
  // timeline and in access_log is written by db.js the moment private data is
  // actually unsealed -- so an authenticated request that reads nothing private
  // (a 404, a revoked document) does not claim in their record that someone read
  // their file. The key reference, not the code, is what gets recorded.
  setAccess({ via: 'consent', key_ref: c.key_ref, code: c.code, action });
  return c.anon_id;
}

// --- Full case history: owner token OR valid consent share code ---
app.get('/api/case/:anonId', (req, res) => {
  let anon_id = auth(req);
  let via = 'owner';
  if (!anon_id) {
    const a = consentAccess(req, req.params.anonId, 'case');
    if (a) { anon_id = a; via = 'consent'; }
  }
  if (!anon_id) return res.status(403).json({ error: 'permission required (token or share code)', code: 'permission_required_token_or_share_code' });
  // The key is opened *before* the history is read, so that when someone else is
  // reading this case, the entry recording it is already part of the history they
  // are handed -- and part of the history the owner sees a second later. A
  // transparency record that lags one request behind is one people learn to
  // distrust.
  const dek = dekFor(anon_id);
  const rows = db.prepare(`
    SELECT e.seq, e.ts, e.kind, e.status, e.anon_id, e.payload_v, e.priv, e.priv_commit, e.redacted,
           e.lat, e.lon, e.note, e.doc_name, e.doc_mime, e.doc_type, e.prev_hash, e.hash,
           e.acc_via, e.acc_key_ref, e.acc_action,
           ct.name AS center
    FROM events e LEFT JOIN centers ct ON ct.id=e.center_id
    WHERE e.anon_id=? ORDER BY e.seq`).all(anon_id);
  const events = rows.map(r => {
    const p = readPriv(r, dek);
    return {
      seq: r.seq, ts: r.ts, kind: r.kind, status: r.status, center: r.center,
      lat: p.lat, lon: p.lon, note: p.note, doc_name: p.doc_name, doc_type: p.doc_type,
      // An access entry is handed over parsed as well as raw: the client renders
      // it in the reader's language, and the raw note stays exactly as it was
      // written into the chain so it can still be checked against priv_commit.
      access: r.kind === 'access' ? parseAccessNote(p.note) : undefined,
      // an erased event says so instead of quietly looking like an empty one
      redacted: p.redacted, prev_hash: r.prev_hash, hash: r.hash,
    };
  });
  res.json({ anon_id, access: via, events });
});

// --- Download a private document ---
app.get('/api/case/:anonId/doc/:seq', (req, res) => {
  let anon_id = auth(req);
  if (!anon_id) anon_id = consentAccess(req, req.params.anonId, 'document');
  if (!anon_id) return res.status(403).json({ error: 'permission required', code: 'permission_required' });
  const d = db.prepare(`SELECT anon_id, ts, kind, payload_v, priv, priv_commit, redacted, doc_name, doc_mime, doc_blob
    FROM events WHERE seq=? AND anon_id=? AND kind='document'`).get(req.params.seq, anon_id);
  if (!d) return res.status(404).json({ error: 'not found', code: 'not_found' });
  const dek = dekFor(anon_id);
  const meta = readPriv(d, dek);
  const blob = d.doc_blob ? open(dek, d.doc_blob, `${anon_id}|${d.ts}|doc`, anon_id) : null;
  // After erasure the key is destroyed, so this is permanent and not an error to
  // retry: say so plainly rather than returning a 500 that invites a bug report.
  if (!blob) return res.status(410).json({ error: 'document was erased and cannot be recovered', code: 'document_erased' });
  // The MIME type and the file name came from a phone's file picker, i.e. from
  // the network. Two things follow.
  //
  // 1. Serve only types we are willing to be responsible for. If someone (or
  //    something on their phone) uploads text/html, echoing that type back turns
  //    this endpoint into script execution on our own origin, in a browser that
  //    holds a case token — and the reader may be an NGO with a share code, not
  //    the uploader. Anything unrecognised is served as an opaque download.
  // 2. Never interpolate the file name into the header raw: a quote or a newline
  //    in it is header injection. RFC 6266's filename* carries the real name
  //    percent-encoded (so non-Latin names survive), and the plain `filename`
  //    stays an ASCII fallback.
  res.setHeader('Content-Type', safeMime(meta.doc_mime));
  res.setHeader('Content-Disposition', contentDisposition(meta.doc_name || 'document'));
  // Belt and braces for the case where a client opens it as a page anyway.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.send(blob);
});

// Types a browser can display without being able to act on our behalf. PDFs are
// the exception worth naming: the viewer runs scripts, so it is served with the
// sandbox CSP above and as an attachment, never inline.
const VIEWABLE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'image/heic', 'image/heif', 'image/avif', 'application/pdf', 'text/plain']);
function safeMime(m) {
  const t = String(m || '').split(';')[0].trim().toLowerCase();
  return VIEWABLE_MIME.has(t) ? t : 'application/octet-stream';
}
function contentDisposition(name) {
  const clean = String(name).replace(/[\r\n\0]/g, '').replace(/[\\/]/g, '_').slice(0, 120) || 'document';
  const ascii = clean.replace(/[^\x20-\x7e]/g, '_').replace(/["]/g, "'");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
}

// --- Consent management: list + revoke (owner only) ---
app.get('/api/consents/:anonId', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const consents = db.prepare('SELECT code, key_ref, created_at, expires_at, revoked FROM consents WHERE anon_id=? ORDER BY created_at DESC').all(anon_id);
  const accesses = db.prepare('SELECT via, key_ref, code, ts, action FROM access_log WHERE anon_id=? ORDER BY id DESC LIMIT 200').all(anon_id);
  res.json({ consents, accesses });
});

app.post('/api/consent/revoke', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const code = String(req.body?.code || '');
  const row = db.prepare('SELECT key_ref FROM consents WHERE code=? AND anon_id=?').get(code, anon_id);
  const r = db.prepare('UPDATE consents SET revoked=1 WHERE code=? AND anon_id=?').run(code, anon_id);
  if (!r.changes) return res.status(404).json({ error: 'unknown code', code: 'unknown_code' });
  // The chain names the key reference, not the code: the chain is exportable and
  // quotable, and a live share code in a court filing is a live share code.
  appendEvent({ anon_id, kind: 'consent', note: `share code ${row?.key_ref || '-'} revoked` });
  res.json({ ok: true });
});

// --- Case export: signed JSON dossier for legal filings (owner or consent) ---
app.get('/api/export/:anonId', (req, res) => {
  let anon_id = auth(req);
  if (!anon_id) anon_id = consentAccess(req, req.params.anonId, 'export');
  if (!anon_id) return res.status(403).json({ error: 'permission required', code: 'permission_required' });
  const rows = db.prepare(`
    SELECT e.seq, e.ts, e.kind, e.status, e.center_id, e.payload_v, e.anon_id,
           e.priv, e.priv_salt, e.priv_commit, e.redacted,
           e.lat, e.lon, e.note, e.doc_name, e.doc_mime, e.doc_type, e.prev_hash, e.hash,
           e.acc_via, e.acc_key_ref, e.acc_action, ct.name AS center
    FROM events e LEFT JOIN centers ct ON ct.id=e.center_id WHERE e.anon_id=? ORDER BY e.seq`).all(anon_id);
  const dek = dekFor(anon_id);
  const events = rows.map(r => {
    const p = readPriv(r, dek);
    const base = {
      seq: r.seq, ts: r.ts, kind: r.kind, status: r.status, center_id: r.center_id,
      center: r.center, payload_v: r.payload_v || 1,
      prev_hash: r.prev_hash, hash: r.hash,
    };
    if ((r.payload_v || 1) < 2) {
      return {
        ...base, lat: p.lat, lon: p.lon, note: p.note, doc_name: p.doc_name, doc_type: p.doc_type,
        redacted: p.redacted,
      };
    }
    return {
      ...base,
      priv_commit: r.priv_commit,
      // The opening of the commitment. Present while the case lives; after
      // erasure the salt is still here but the values are gone forever, which is
      // the point: the chain stays verifiable, the content does not come back.
      priv_salt: r.priv_salt,
      private: p.redacted ? null : {
        lat: p.lat, lon: p.lon, note: p.note,
        doc_name: p.doc_name, doc_mime: p.doc_mime, doc_type: p.doc_type,
      },
      access: r.kind === 'access' ? parseAccessNote(p.note) : undefined,
      redacted: p.redacted,
    };
  });
  const doc = {
    format: 'refugeestatus.eu case export v2',
    generated_at: new Date().toISOString(),
    anon_id, events,
    // An export that cannot be recomputed by the other side is just a printout.
    // These lines are the whole verification procedure, for both payload
    // versions, including the exact canonical strings: field order matters and
    // nulls are kept.
    chain_note: 'Verify each event: hash = sha256(prev_hash + payload). For payload_v 2, payload = JSON.stringify({anon_id, ts, kind, status, center_id, priv_commit}) in exactly that key order with nulls kept. For payload_v 1 (older events), payload = JSON.stringify({anon_id, ts, kind, status, center_id, lat, lon, note, doc_name[, doc_type]}), doc_type present only if non-null. The first prev_hash is the literal string GENESIS, and every later prev_hash must equal the previous event\'s hash. Independent check: GET /api/audit/' + anon_id,
    commit_note: 'For payload_v 2, the private values are not in the payload; a salted commitment is. Check that the private data shown here is the data that was recorded: priv_commit = sha256(priv_salt + JSON.stringify({lat, lon, note, doc_name, doc_mime, doc_type})) in exactly that key order, nulls kept. This is what lets an erased event stay verifiable: the chain never contained the values, so deleting them breaks nothing, and nobody can substitute different values afterwards either.',
    erasure_note: 'Events with "redacted": true were erased under Art. 17 GDPR. The per-case encryption key was destroyed, so the operator cannot restore them from any backup. Their hashes still recompute; only the content is gone.',
    access_note: 'Events with kind "access" record that private case data was opened by someone other than the case owner. Their note has the fixed form "access via=<consent|operator> key=<key reference> action=<case|document|export|appointments|calendar>". They are appended by the same code path that unwraps the per-case encryption key, so within this application no private field can be read without one, and they are chained like every other event: removing, back-dating or editing one breaks the chain shown above. A key reference (K-XXXX for a share code the person issued, OP-XXXX for the operator key) names the credential used and is not a credential. Owner reads are deliberately not recorded, and repeated reads by the same key within 15 minutes collapse into the first entry.',
    // Honesty about the one case that does NOT recompute. Old events (payload_v
    // 1) hashed the private values directly, so once those values are erased
    // their hash cannot be recomputed by anyone. We do not silently omit this:
    // an opposing party who finds an unverifiable line must be able to read here
    // why, rather than conclude the record was doctored.
    legacy_note: 'For payload_v 1 events that are also "redacted": true, the hash cannot be recomputed, because that older format hashed the private values themselves and those values no longer exist. The prev_hash links still chain correctly, so insertion or reordering remains detectable. Events created in the current format (payload_v 2) recompute even after erasure.',
  };
  res.setHeader('Content-Disposition', `attachment; filename="${anon_id}-export.json"`);
  res.json(doc);
});

// --- Aggregate statistics: public, for NGO reporting / press ---
// Headline numbers only count cases whose trust tier is 'verified' or 'active'
// (see server/sybil.js): a single person creating cases out of boredom cannot
// move any published figure, because fresh unconfirmed cases are reported
// separately under data_quality instead of being mixed into the totals.
app.get('/api/stats', (req, res) => {
  const trust = trustMap();
  // ?include=all returns the unweighted numbers as well, so no one has to take
  // the trust filter on faith: both views are public and can be compared.
  const all = String(req.query.include || '') === 'all';
  const counted = new Set([...trust].filter(([, t]) => all || COUNTED.has(t)).map(([id]) => id));
  const inc = id => counted.has(id);
  const tiers = {};
  for (const t of trust.values()) tiers[t] = (tiers[t] || 0) + 1;

  const statusRows = db.prepare(`
    SELECT c.anon_id, COALESCE(s.status,'unknown') status FROM cases c
    LEFT JOIN (SELECT anon_id, status FROM events WHERE status IS NOT NULL
               GROUP BY anon_id HAVING seq=MAX(seq)) s ON s.anon_id=c.anon_id`).all();
  const statusCount = {};
  for (const r of statusRows) if (inc(r.anon_id)) statusCount[r.status] = (statusCount[r.status] || 0) + 1;
  const byStatus = Object.entries(statusCount).map(([status, n]) => ({ status, n })).sort((a, b) => b.n - a.n);

  const centerRows = db.prepare(`
    SELECT DISTINCT e.anon_id, ct.id cid, ct.name center, ct.type,
           julianday('now') - julianday(c.created_at) AS days
    FROM events e JOIN centers ct ON ct.id=e.center_id JOIN cases c ON c.anon_id=e.anon_id`).all();
  const centerAgg = new Map();
  for (const r of centerRows) {
    if (!inc(r.anon_id)) continue;
    const a = centerAgg.get(r.cid) || { center: r.center, type: r.type, cases: 0, sum: 0 };
    a.cases++; a.sum += r.days;
    centerAgg.set(r.cid, a);
  }
  const byCenter = [...centerAgg.values()]
    .map(a => ({ center: a.center, type: a.type, cases: a.cases, avg_days: Math.round(a.sum / a.cases) }))
    .sort((a, b) => b.cases - a.cases);

  // The three edge-case lists are the part a journalist or lawyer actually
  // reads, and a bare ID plus one number says too little: "514 days" is a
  // different story in a detention centre than in federal care. So every row
  // carries the same public-safe context the public table already shows —
  // current status, last known facility (+kind), when it was last seen and how
  // many check-ins back it up. Never GPS, notes or documents.
  const ctxQ = db.prepare(`
    SELECT
      (SELECT status FROM events e WHERE e.anon_id=? AND e.status IS NOT NULL ORDER BY seq DESC LIMIT 1) AS status,
      (SELECT ts FROM events e WHERE e.anon_id=? AND kind NOT IN ('access') ORDER BY seq DESC LIMIT 1) AS last_seen,
      (SELECT COUNT(*) FROM events e WHERE e.anon_id=? AND kind='checkin') AS checkins,
      (SELECT demo FROM cases c WHERE c.anon_id=?) AS demo,
      (SELECT ct.name FROM events e JOIN centers ct ON ct.id=e.center_id
         WHERE e.anon_id=? AND e.center_id IS NOT NULL ORDER BY seq DESC LIMIT 1) AS center,
      (SELECT ct.type FROM events e JOIN centers ct ON ct.id=e.center_id
         WHERE e.anon_id=? AND e.center_id IS NOT NULL ORDER BY seq DESC LIMIT 1) AS center_type`);
  const ctx = rows => rows.map(r => {
    const c = ctxQ.get(r.anon_id, r.anon_id, r.anon_id, r.anon_id, r.anon_id, r.anon_id) || {};
    const seen = c.last_seen ? Math.floor((Date.now() - Date.parse(c.last_seen)) / 86400000) : null;
    return { ...r, ...c, status: c.status || 'unknown', days_since_seen: seen, trust: trust.get(r.anon_id) };
  });

  // Regulation (EU) 2024/1348: first-instance asylum decision due within 6 months
  const longWaits = db.prepare(`
    SELECT anon_id, created_at,
           CAST(julianday('now') - julianday(created_at) AS INTEGER) days
    FROM cases WHERE julianday('now') - julianday(created_at) > 180
    ORDER BY days DESC LIMIT 200`).all().filter(r => inc(r.anon_id)).slice(0, 50);
  // Directive (EU) 2024/1346 / Return Directive: detention as short as possible.
  // Flag anyone whose latest status has been 'detention' for over 60 days.
  const detentionLong = db.prepare(`
    SELECT e.anon_id, MIN(e.ts) since,
           CAST(julianday('now') - julianday(MIN(e.ts)) AS INTEGER) days
    FROM events e
    JOIN (SELECT anon_id, status FROM events WHERE status IS NOT NULL
          GROUP BY anon_id HAVING seq=MAX(seq)) cur
      ON cur.anon_id=e.anon_id AND cur.status='detention'
    WHERE e.status='detention'
      AND e.seq > COALESCE((SELECT MAX(seq) FROM events x
                            WHERE x.anon_id=e.anon_id AND x.status IS NOT NULL AND x.status!='detention'), 0)
    GROUP BY e.anon_id HAVING days > 60 ORDER BY days DESC LIMIT 200`).all().filter(r => inc(r.anon_id)).slice(0, 50);
  const stale = db.prepare(`
    SELECT c.anon_id, MAX(e.ts) last_seen FROM cases c JOIN events e ON e.anon_id=c.anon_id AND e.kind NOT IN ('access')
    GROUP BY c.anon_id HAVING julianday('now') - julianday(MAX(e.ts)) > 30
    ORDER BY last_seen LIMIT 200`).all().filter(r => inc(r.anon_id)).slice(0, 50);
  res.json({
    by_status: byStatus, by_center: byCenter, long_waits: ctx(longWaits),
    detention_over_60d: ctx(detentionLong), missing_30d: ctx(stale),
    // Transparency about the counting rule itself: readers see how many cases
    // were left out and why, instead of a single unexplained number.
    data_quality: {
      counted: counted.size,
      total: trust.size,
      tiers,
      unweighted: all,
      rule: 'Headline figures count only cases created from a staff-issued invite (verified) or corroborated by activity on several days (active). Uncorroborated new cases and cases flagged as bulk-created are excluded.',
    },
  });
});

// --- Legal aid directory (per country, static) ---
const LEGAL_AID = {
  AT: [
    { name: 'BBU Rechtsberatung', info: 'Free state legal counselling in asylum procedures', url: 'https://www.bbu.gv.at', phone: '+43 1 2676 8709 460' },
    { name: 'Caritas Österreich', info: 'Counselling, shelter, legal help', url: 'https://www.caritas.at', phone: '+43 1 488 31 0' },
    { name: 'Diakonie Flüchtlingsdienst', info: 'Independent legal advice, appeals', url: 'https://fluechtlingsdienst.diakonie.at', phone: '+43 1 402 67 54' },
    { name: 'Volkshilfe Österreich', info: 'Social support, basic care counselling', url: 'https://www.volkshilfe.at', phone: '+43 1 402 62 09' },
    { name: 'UNHCR Österreich', info: 'UN Refugee Agency Austria', url: 'https://www.unhcr.org/at', phone: '+43 1 26060 4048' },
    { name: 'asylkoordination österreich', info: 'NGO network, referrals', url: 'https://www.asyl.at', phone: '+43 1 532 12 91' },
  ],
};
app.get('/api/legalaid', (req, res) => res.json(LEGAL_AID[req.query.country || 'AT'] || []));

// --- Art. 17 GDPR erasure ----------------------------------------------------
// Crypto-shredding, not column blanking. The old implementation set lat/note/
// doc_blob to NULL in the live database, which is a promise it could not keep:
// every nightly backup still held the plaintext, and the values had been fed
// into the hash chain, so erasing them broke verification of the person's own
// record. Now:
//   1. the per-case DEK is deleted   -> GPS, notes, document bytes and file
//      names become unreadable everywhere the ciphertext exists, including in
//      backups and in any copy someone has already taken of the DB file;
//   2. the ciphertext is overwritten with NULL as well, so a live server holds
//      nothing at all (belt and braces: 1 alone already suffices);
//   3. appointments (free-text titles) are deleted outright;
//   4. share codes are revoked, family links cut;
//   5. the chain still verifies, because payload_v 2 events only ever committed
//      to a salted hash of the private half — see /api/export.
// The case row itself stays as an anonymous tombstone: an id, timestamps and a
// status, which is what the public statistics were built on and contains nothing
// about a person. Art. 17(3)(b)/(d) and recital 26 cover keeping that.
app.post('/api/erase', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const prior = db.prepare('SELECT ts FROM erasures WHERE anon_id=?').get(anon_id);
  const ts = new Date().toISOString();
  let receipt;
  const tx = db.transaction(() => {
    const counts = db.prepare(`SELECT
        COUNT(*) AS n,
        SUM(CASE WHEN doc_blob IS NOT NULL THEN 1 ELSE 0 END) AS docs
      FROM events WHERE anon_id=? AND (priv IS NOT NULL OR note IS NOT NULL OR lat IS NOT NULL OR doc_blob IS NOT NULL)`)
      .get(anon_id);
    const appts = db.prepare('SELECT COUNT(*) c FROM appointments WHERE anon_id=?').get(anon_id).c;
    const codes = db.prepare('SELECT COUNT(*) c FROM consents WHERE anon_id=? AND revoked=0').get(anon_id).c;

    // (1) destroy the key. This is the step that makes the rest true.
    db.prepare('DELETE FROM case_keys WHERE anon_id=?').run(anon_id);
    // (2) drop the ciphertext and any legacy plaintext columns. priv_salt and
    //     priv_commit stay: they carry no content and keep the chain checkable.
    db.prepare(`UPDATE events SET redacted=1
      WHERE anon_id=? AND kind != 'access' AND (priv IS NOT NULL OR doc_blob IS NOT NULL
                           OR note IS NOT NULL OR lat IS NOT NULL OR doc_name IS NOT NULL)`).run(anon_id);
    db.prepare(`UPDATE events SET priv=NULL, doc_blob=NULL, cell_hash=NULL,
        lat=NULL, lon=NULL, note=NULL, doc_name=NULL, doc_mime=NULL, doc_type=NULL
      WHERE anon_id=?`).run(anon_id);
    // (3) appointment titles are prose the person typed ("BFA interview",
    //     sometimes a lawyer's name): private data like a note.
    db.prepare('DELETE FROM appointments WHERE anon_id=?').run(anon_id);
    // (4) nobody keeps reading, and nobody keeps seeing an erased case
    db.prepare('UPDATE consents SET revoked=1 WHERE anon_id=?').run(anon_id);
    db.prepare('DELETE FROM household_members WHERE anon_id=? OR guardian_id=?').run(anon_id, anon_id);
    // The access log records who read the case, keyed by share code, not by
    // person; it is the person's own transparency record and it goes too.
    // The *chained* access entries deliberately stay (see db.js): erasure must
    // destroy what the person wrote, not the record of who read it -- otherwise
    // any read could be laundered by encouraging the person to erase.
    db.prepare('DELETE FROM access_log WHERE anon_id=?').run(anon_id);
    // Abuse signals about this case are not needed to keep a tombstone honest.
    db.prepare('UPDATE cases SET erased=1, ip_hash=NULL WHERE anon_id=?').run(anon_id);

    receipt = {
      anon_id, ts,
      events_sealed: counts.n || 0,
      docs_destroyed: counts.docs || 0,
      appts_destroyed: appts,
      codes_revoked: codes,
      key_destroyed: 1,
    };
    db.prepare(`INSERT OR REPLACE INTO erasures
      (anon_id, ts, events_sealed, docs_destroyed, appts_destroyed, codes_revoked, key_destroyed)
      VALUES (@anon_id,@ts,@events_sealed,@docs_destroyed,@appts_destroyed,@codes_revoked,@key_destroyed)`)
      .run(receipt);
  });
  tx();
  // The erasure is itself an event, so the record shows that something was
  // removed and when — the alternative is a chain with a silent gap, which is
  // worse for the person than an honest "redacted here".
  if (!prior) appendEvent({ anon_id, kind: 'erased', note: null });
  res.json({
    ok: true,
    ...receipt,
    method: 'crypto-shredding: the per-case encryption key was destroyed',
    note: 'GPS, notes, documents and appointments are unrecoverable, including from backups, because the key that could read them no longer exists. Share codes revoked, family links cut, access log deleted. The hash chain still verifies and an anonymous tombstone remains for the public statistics.',
    verify: `/api/erasure/${anon_id}`,
  });
});

// --- Erasure receipt: proof, for the person and for a supervisory authority ---
// Public on purpose and safe to be: it contains counts and a timestamp, nothing
// about anybody. A person who erased their case can show that it happened, and
// anyone auditing us can confirm the key is really gone rather than taking the
// word of a press release.
app.get('/api/erasure/:anonId', (req, res) => {
  const anon_id = req.params.anonId;
  const r = db.prepare('SELECT * FROM erasures WHERE anon_id=?').get(anon_id);
  if (!r) return res.status(404).json({ error: 'no erasure recorded for this id', code: 'no_erasure' });
  const keyGone = !db.prepare('SELECT 1 FROM case_keys WHERE anon_id=?').get(anon_id);
  const leftovers = db.prepare(`SELECT COUNT(*) c FROM events
    WHERE anon_id=? AND (priv IS NOT NULL OR doc_blob IS NOT NULL OR note IS NOT NULL OR lat IS NOT NULL)`)
    .get(anon_id).c;
  const appts = db.prepare('SELECT COUNT(*) c FROM appointments WHERE anon_id=?').get(anon_id).c;
  res.json({
    ...r,
    key_destroyed: keyGone,
    private_rows_remaining: leftovers,
    appointments_remaining: appts,
    // If this is ever false, we have a bug and the claim on the privacy page is
    // false with it. Checked by the test suite on every run.
    complete: keyGone && leftovers === 0 && appts === 0,
    legal_basis: 'Art. 17 GDPR',
  });
});

// --- CSV exports for administrations ---
function toCsv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = v => v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n');
}
app.get('/api/public.csv', (_req, res) => {
  const rows = db.prepare(`
    SELECT c.anon_id, c.created_at,
      CAST(julianday('now') - julianday(c.created_at) AS INTEGER) days_in_system,
      (SELECT status FROM events e WHERE e.anon_id=c.anon_id AND e.status IS NOT NULL ORDER BY seq DESC LIMIT 1) status,
      (SELECT COUNT(*) FROM events e WHERE e.anon_id=c.anon_id AND kind='checkin') checkins,
      (SELECT ts FROM events e WHERE e.anon_id=c.anon_id AND kind NOT IN ('access') ORDER BY seq DESC LIMIT 1) last_seen,
      (SELECT ct.name FROM events e JOIN centers ct ON ct.id=e.center_id
         WHERE e.anon_id=c.anon_id AND e.center_id IS NOT NULL ORDER BY seq DESC LIMIT 1) center
    FROM cases c WHERE c.erased=0 ORDER BY c.created_at`).all();
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="refugeestatus-public.csv"');
  res.send(toCsv(rows));
});
app.get('/api/stats.csv', (_req, res) => {
  const rows = db.prepare(`
    SELECT ct.country, ct.name center, ct.type, COUNT(DISTINCT e.anon_id) cases,
           ROUND(AVG(julianday('now') - julianday(c.created_at))) avg_days_in_system
    FROM events e JOIN centers ct ON ct.id=e.center_id JOIN cases c ON c.anon_id=e.anon_id
    WHERE c.erased=0 GROUP BY ct.id ORDER BY cases DESC`).all();
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="refugeestatus-centers.csv"');
  res.send(toCsv(rows));
});

// --- Appointments / deadlines (BFA interviews, appeal deadlines) ---
// Owner manages; NGO with consent can view. Creation is also chained as an event.
app.post('/api/appointment', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const { due_ts, title } = req.body || {};
  if (!due_ts || !title || isNaN(Date.parse(due_ts))) return res.status(400).json({ error: 'due_ts (ISO) and title required', code: 'due_ts_iso_and_title_required' });
  // The title is prose the person typed. Sealed with the case DEK like a note,
  // so a leaked DB file does not read "appeal hearing, lawyer Meier, Tuesday".
  const dek = dekFor(anon_id);
  const clean = String(title).slice(0, 200);
  const stored = dek ? seal(dek, Buffer.from(clean, 'utf8')).toString('base64') : clean;
  db.prepare('INSERT INTO appointments (anon_id, due_ts, title, created_at, sealed) VALUES (?,?,?,?,?)')
    .run(anon_id, due_ts, stored, new Date().toISOString(), dek ? 1 : 0);
  appendEvent({ anon_id, kind: 'appointment', note: `${clean} due ${due_ts}` });
  res.json({ ok: true });
});

app.post('/api/appointment/done', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  db.prepare('UPDATE appointments SET done=1 WHERE id=? AND anon_id=?').run(Number(req.body?.id), anon_id);
  res.json({ ok: true });
});

app.get('/api/appointments/:anonId', (req, res) => {
  let anon_id = auth(req);
  if (!anon_id) anon_id = consentAccess(req, req.params.anonId, 'appointments');
  if (!anon_id) return res.status(403).json({ error: 'permission required', code: 'permission_required' });
  const dek = dekFor(anon_id);
  res.json(db.prepare('SELECT id, due_ts, title, done, created_at, sealed FROM appointments WHERE anon_id=? ORDER BY due_ts')
    .all(anon_id).map(a => ({ ...a, sealed: undefined, title: apptTitle(a, dek) })));
});

// One reader for both storage shapes: sealed base64 for new rows, plain text for
// rows written before appointments were sealed.
function apptTitle(a, dek) {
  if (!a.sealed) return a.title;
  if (!dek) return null;
  const out = open(dek, Buffer.from(a.title, 'base64'));
  return out ? out.toString('utf8') : null;
}

// --- ICS calendar export: anonymous appointment reminders without email/SMS.
// The refugee downloads this once; their phone's calendar then reminds them
// of BFA interviews and appeal deadlines with no server-side identity at all.
app.get('/api/appointments/:anonId/calendar.ics', (req, res) => {
  let anon_id = auth(req);
  if (!anon_id) anon_id = consentAccess(req, req.params.anonId, 'calendar');
  if (!anon_id) return res.status(403).json({ error: 'permission required', code: 'permission_required' });
  const dek = dekFor(anon_id);
  const appts = db.prepare('SELECT id, due_ts, title, done, sealed FROM appointments WHERE anon_id=? AND done=0 ORDER BY due_ts').all(anon_id)
    .map(a => ({ ...a, title: apptTitle(a, dek) }))
    .filter(a => a.title);
  const icsDate = iso => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const now = icsDate(new Date().toISOString());
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//refugeestatus.eu//appointments//EN',
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:refugeestatus ${anon_id}`,
  ];
  for (const a of appts) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:appt-${a.id}-${anon_id}@refugeestatus.eu`,
      `DTSTAMP:${now}`,
      `DTSTART:${icsDate(a.due_ts)}`,
      `SUMMARY:${esc(a.title)}`,
      `DESCRIPTION:${esc(`refugeestatus.eu case ${anon_id}. Missing this date can seriously harm your asylum case.`)}`,
      // remind 2 days and 3 hours ahead: enough to arrange transport
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(a.title)}`, 'TRIGGER:-P2D', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(a.title)}`, 'TRIGGER:-PT3H', 'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="refugeestatus-${anon_id}.ics"`);
  res.send(lines.join('\r\n') + '\r\n');
});

// --- Offline proof: signed snapshot the refugee can show as a QR code ---
// Contains: anon_id, current status, last check-in ts/center, chain head hash,
// issue time. Signed with the server's Ed25519 key; anyone with the public key
// (GET /api/proof-key, also embedded in the web app) can verify it WITHOUT
// network access. No GPS, notes or documents are included.
app.get('/api/proof/:anonId', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const head = db.prepare('SELECT seq, ts, hash FROM events WHERE anon_id=? ORDER BY seq DESC LIMIT 1').get(anon_id);
  const st = db.prepare(`SELECT e.ts, e.status, ct.name center FROM events e
    LEFT JOIN centers ct ON ct.id=e.center_id
    WHERE e.anon_id=? AND e.status IS NOT NULL ORDER BY e.seq DESC LIMIT 1`).get(anon_id);
  const payload = {
    v: 1, id: anon_id, iat: new Date().toISOString(),
    status: st?.status || 'unknown', status_ts: st?.ts || null, center: st?.center || null,
    chain_head: head?.hash || null,
    chain_len: db.prepare('SELECT COUNT(*) c FROM events WHERE anon_id=?').get(anon_id).c,
  };
  res.json({ proof: signProof(payload), payload, public_key: SIGN_PUB_RAW });
});

// Public key for third parties (border staff, NGOs) — static, cacheable.
app.get('/api/proof-key', (_req, res) => {
  res.json({ alg: 'Ed25519', format: 'raw base64url (JWK x)', public_key: SIGN_PUB_RAW });
});

// Online verification fallback: POST a proof string, server checks the signature.
app.post('/api/proof/verify', (req, res) => {
  const p = String(req.body?.proof || '');
  const m = p.match(/^rsp1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
  if (!m) return res.status(400).json({ valid: false, error: 'malformed proof', code: 'malformed_proof' });
  const pub = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: SIGN_PUB_RAW }, format: 'jwk' });
  const valid = crypto.verify(null, Buffer.from(`rsp1.${m[1]}`), pub, Buffer.from(m[2], 'base64url'));
  let payload = null;
  try { payload = JSON.parse(Buffer.from(m[1], 'base64url').toString()); } catch { /* opaque */ }
  res.json({ valid, payload: valid ? payload : null });
});

// --- Audit: anyone can verify the hash chain of a case (no private data) ---
// --- Family / household links ---
// See server/family.js for the full threat model. In short: joining needs a
// short-lived code typed in person, membership reveals nothing beyond what the
// public table already shows, leaving is unilateral and instant, sizes are
// capped, and membership never lifts anyone's trust tier.
app.get('/api/family/:anonId', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  res.json(family.view(anon_id) || { household_id: null, members: [] });
});

app.post('/api/family/create', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const r = family.create(anon_id);
  if (r.error) return res.status(400).json(r);
  res.json(family.view(anon_id));
});

app.post('/api/family/code', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const r = family.issueCode(anon_id);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

app.post('/api/family/join', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  // Guessing a 6-character code is throttled hard: a smuggler must not be able
  // to brute-force their way into a stranger's household.
  if (rateLimited(anon_id, 5, 3600_000, joinHits)) return res.status(429).json({ error: 'too many attempts, try again later', code: 'too_many_attempts_try_again_later' });
  const r = family.join(anon_id, req.body?.code);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

app.post('/api/family/leave', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const r = family.leave(anon_id);
  if (r.error) return res.status(400).json(r);
  res.json(r);
});

// A child with no phone: the guardian creates a full, ordinary case (own id,
// own token, own PIN, own chain) and is recorded as acting for it. The proof of
// work is paid again, so this is not a cheaper way to make cases.
app.post('/api/family/dependent', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const pow = checkPow(req.body?.challenge, req.body?.nonce);
  if (!pow.ok) return res.status(400).json({ error: pow.error, code: pow.code, need_pow: true });
  if (!family.membership(anon_id)) family.create(anon_id);
  const child = randId();
  const token = crypto.randomBytes(24).toString('base64url');
  const rejoin_key = crypto.randomBytes(12).toString('base64url');
  const pin = /^\d{6}$/.test(String(req.body?.pin || '')) ? String(req.body.pin) : newPin();
  db.prepare(`INSERT INTO cases (anon_id, token_hash, created_at, pin_hash, rejoin_hash, origin, ip_hash, pow_bits, demo)
    VALUES (?,?,?,?,?,'self',?,?,?)`)
    .run(child, sha256(token), new Date().toISOString(), hashPin(pin), sha256(rejoin_key), ipHash(req.ip), pow.bits, DEMO);
  // The child gets its own key: erasing the child erases the child, and a
  // guardian's key never opens it.
  createCaseKey(child);
  appendEvent({ anon_id: child, kind: 'registered', status: 'unknown', note: 'opened by a guardian' });
  // Deliberately no noteAnchor(): a parent registering four children from one
  // phone is the normal case, not a bulk run. The 4-dependent cap and the
  // inherited (capped) trust tier are what bound this path.
  const r = family.attachDependent(anon_id, child);
  if (r.error) return res.status(400).json(r);
  res.json({ anon_id: child, token, pin, rejoin_key, role: 'dependent' });
});

// Check in on behalf of a dependent. Written into the CHILD's chain, marked as
// guardian-made, so the record never claims the child did it itself.
app.post('/api/family/checkin', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const child = String(req.body?.child || '');
  if (!family.guards(anon_id, child)) return res.status(403).json({ error: 'not your dependent', code: 'not_your_dependent' });
  const { status, center_id } = req.body;
  // No coordinates, exactly as for an adult's own check-in -- and least of all
  // for a child's record, which the child inherits and cannot yet consent to.
  const r = appendEvent({
    anon_id: child, kind: 'checkin', status, center_id, note: 'by guardian',
    lat: null, lon: null,
  });
  res.json({ ok: true, ...r });
});

// Hand a dependent over to themselves: fresh token and PIN that the guardian
// does not learn, guardianship dropped, and the guardian cannot undo it.
app.post('/api/family/release', (req, res) => {
  const anon_id = auth(req);
  if (!anon_id) return res.status(401).json({ error: 'invalid id or token', code: 'invalid_id_or_token' });
  const child = String(req.body?.child || '');
  if (!family.guards(anon_id, child)) return res.status(403).json({ error: 'not your dependent', code: 'not_your_dependent' });
  const token = crypto.randomBytes(24).toString('base64url');
  const rejoin_key = crypto.randomBytes(12).toString('base64url');
  const pin = newPin();
  db.prepare('UPDATE cases SET token_hash=?, pin_hash=?, rejoin_hash=? WHERE anon_id=?')
    .run(sha256(token), hashPin(pin), sha256(rejoin_key), child);
  family.releaseDependent(child);
  res.json({ anon_id: child, token, pin, rejoin_key });
});

app.get('/api/audit/:anonId', (req, res) => {
  const rows = db.prepare('SELECT seq, ts, kind, prev_hash, hash FROM events WHERE anon_id=? ORDER BY seq')
    .all(req.params.anonId);
  if (!rows.length) return res.status(404).json({ error: 'unknown id', code: 'unknown_id' });
  let ok = rows[0].prev_hash === 'GENESIS';
  for (let i = 1; i < rows.length; i++) if (rows[i].prev_hash !== rows[i-1].hash) ok = false;
  // This endpoint is public, because a tamper-evident record only its operator
  // can check is not one. But "somebody with a key opened this case on Tuesday"
  // is not a public fact: for our users it can mean "this person has a lawyer" or
  // "this file is being examined", which is precisely the signal we exist not to
  // emit. So the row stays -- the chain must be complete or it cannot be verified
  // at all -- and only its label is withheld from strangers. The owner, and the
  // export they can hand to a court, sees all of it.
  const owner = auth(req) === req.params.anonId;
  const events = owner ? rows : rows.map(r => r.kind === 'access' ? { ...r, kind: null } : r);
  res.json({ anon_id: req.params.anonId, chain_intact: ok, trust: trustOf(req.params.anonId), events });
});

// --- Data quality, in the open ---
// Anyone (press, NGO, ministry) can see how many cases are corroborated, how
// many are still unconfirmed, and how many were set aside as bulk-created.
// Publishing the rule and the counts is the honest alternative to pretending
// an anonymous register cannot be spammed.
app.get('/api/integrity', (_req, res) => {
  const trust = trustMap();
  const tiers = {};
  for (const t of trust.values()) tiers[t] = (tiers[t] || 0) + 1;
  const counted = [...trust.values()].filter(t => COUNTED.has(t)).length;
  res.json({
    tiers,
    // The same three numbers /api/stats reports, repeated here so the counting
    // rule and its effect can be read in one place, as the About page says.
    counted,
    total: trust.size,
    excluded: trust.size - counted,
    rule: 'Headline figures count only cases created from a staff-issued invite (verified) or corroborated by activity on several days (active). Uncorroborated new cases and cases flagged as bulk-created are excluded.',
    unweighted_figures: '/api/stats?include=all',
    definitions: {
      verified: 'created from a staff-issued invite sticker handed over in person',
      active: 'self-created and corroborated by activity on several distinct days over time',
      new: 'self-created, not yet corroborated - shown but not counted in headline figures',
      flagged: 'part of a detected bulk-creation cluster - hidden from the public table and all figures',
    },
    safeguards: [
      'proof-of-work per registration, difficulty rising per network per day',
      'per-IP registration rate limit',
      'correlation scan: same-network same-day bursts, GPS/minute clones',
      'trust-weighted public figures; flagged cases excluded, never deleted',
      'flags are reversible: a case that behaves like a real person is un-flagged',
    ],
    privacy_note: 'IPs are never stored. Only sha256(daily rotating pepper + IP) is kept, and both pepper and hash are deleted after 7 days.',
  });
});

// Periodic maintenance: forget old network signals, re-run the sybil scan.
function maintenance() {
  try { forgetOldSignals(); scanSybil(); } catch (e) { console.error('maintenance failed', e); }
}
maintenance();
setInterval(maintenance, 60 * 60_000).unref();

const PORT = process.env.PORT || 8787;
app.listen(PORT, '127.0.0.1', () => console.log(`api on http://127.0.0.1:${PORT}`));
