import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newDek, wrapDek, unwrapDek, seal, open, OPERATOR_KEY_REF } from './keys.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new Database(process.env.RS_DB || path.join(__dirname, 'refugeestatus.db'));
db.pragma('journal_mode = WAL');
// secure_delete overwrites freed pages instead of leaving them readable in the
// file. Erasure deletes rows (appointments, wrapped keys); without this, the old
// bytes sit in the free list until something happens to reuse the page, and a
// seized or leaked DB file still yields them.
db.pragma('secure_delete = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS centers (
  id INTEGER PRIMARY KEY,
  country TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,          -- reception | detention | federal_care
  operator TEXT,
  lat REAL, lon REAL,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS cases (
  anon_id TEXT PRIMARY KEY,     -- public anonymous id, e.g. RS-7F3K-Q2M8
  token_hash TEXT NOT NULL,     -- sha256 of secret token (never stored plain)
  created_at TEXT NOT NULL,     -- ISO timestamp
  lang TEXT DEFAULT 'en'
);

-- Append-only, hash-chained event log. No UPDATE/DELETE is ever issued.
CREATE TABLE IF NOT EXISTS events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  anon_id TEXT NOT NULL REFERENCES cases(anon_id),
  ts TEXT NOT NULL,
  kind TEXT NOT NULL,           -- registered | checkin | document | consent | status
  status TEXT,                  -- free | reception | detention | deported | released | unknown
  center_id INTEGER,
  lat REAL, lon REAL,
  note TEXT,
  doc_name TEXT, doc_mime TEXT, doc_blob BLOB,  -- private: only via token/consent
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL            -- sha256(prev_hash + canonical payload) => tamper-evident
);

CREATE TABLE IF NOT EXISTS consents (
  code TEXT PRIMARY KEY,        -- share code the refugee hands to an NGO
  anon_id TEXT NOT NULL REFERENCES cases(anon_id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS access_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  anon_id TEXT NOT NULL,
  code TEXT NOT NULL,           -- which share code was used
  ts TEXT NOT NULL,
  action TEXT NOT NULL          -- case | document | export | appointments | calendar
);
`);

// --- Reading a case is an event, not a log line -------------------------------
// The privacy notice used to say "the operator could technically read your data;
// we don't". A promise is not a control. Every read of private data by anyone
// other than the owner now appends an `access` event to the case's hash chain,
// so it is (a) visible to the person in their own timeline, (b) append-only and
// tamper-evident like everything else, and (c) impossible to remove afterwards
// without breaking a chain the person and the public can verify.
//
// `key_ref` names the credential that was used, never the credential itself: a
// share code gets a short public reference (K-XXXX) at issue time, the operator
// key gets a truncated fingerprint (OP-XXXX). It is safe to display, safe to
// print in a court filing, and useless as a key.
try { db.exec('ALTER TABLE consents ADD COLUMN key_ref TEXT'); } catch { /* exists */ }
try { db.exec("ALTER TABLE access_log ADD COLUMN via TEXT NOT NULL DEFAULT 'consent'"); } catch { /* exists */ }
try { db.exec('ALTER TABLE access_log ADD COLUMN key_ref TEXT'); } catch { /* exists */ }
db.exec('CREATE INDEX IF NOT EXISTS idx_access ON access_log(anon_id, id)');
// An access event carries its facts twice, on purpose.
//
// The authoritative copy is the sealed, committed note, which is what the hash
// chain covers. These plaintext columns are the *readable* copy, and they exist
// so that an access record outlives erasure: destroying the case key must destroy
// what the person wrote, not the record of who read it. Accountability that
// evaporates the moment someone exercises their right to erasure is exactly the
// kind that gets exercised on the operator's terms.
//
// The copy cannot drift from the original without being caught: the commitment
// is sha256(priv_salt + the private JSON), the salt survives erasure, and
// `checkCommit` recomputes it from the revealed values. So an operator who edits
// these columns to say a different key read the case produces an event whose
// commitment no longer opens -- visibly, to the person and to their lawyer.
try { db.exec('ALTER TABLE events ADD COLUMN acc_via TEXT'); } catch { /* exists */ }
try { db.exec('ALTER TABLE events ADD COLUMN acc_key_ref TEXT'); } catch { /* exists */ }
try { db.exec('ALTER TABLE events ADD COLUMN acc_action TEXT'); } catch { /* exists */ }
// Older share codes predate key references. Derive one from the code hash so a
// timeline entry can still name the key: truncated sha256 is not reversible to
// the code, and the code itself is never shown to anyone but its holder.
for (const c of db.prepare('SELECT code FROM consents WHERE key_ref IS NULL').all()) {
  db.prepare('UPDATE consents SET key_ref=? WHERE code=?')
    .run('K-' + crypto.createHash('sha256').update(c.code).digest('hex').slice(0, 4).toUpperCase(), c.code);
}

// guarded migrations
try { db.exec('ALTER TABLE cases ADD COLUMN erased INTEGER DEFAULT 0'); } catch { /* exists */ }
// The UI language used to be stored on the case at registration. It was read by
// nothing and answered a question nobody should be able to ask of this table:
// "which of these anonymous people speak Arabic?" — a proxy for origin sitting
// beside every case. The client no longer sends it; wipe what old clients left.
try { db.exec("UPDATE cases SET lang='en' WHERE lang IS NOT NULL AND lang != 'en'"); } catch { /* no column */ }
// --- Test records ------------------------------------------------------------
// While this is an alpha, most of what the public table shows was typed by us or
// generated by seed.js. A reader cannot tell that apart from a real case, and an
// anonymous register whose rows might be fiction is worse than one that says
// which rows are. `demo=1` marks a row as a test record: it is shown and counted
// exactly as before (the trust tiers already decide what counts), but it is
// badged wherever an ID appears, so no reader mistakes it for a person.
//
// The backfill runs exactly once (the ALTER only succeeds once): every row that
// existed before this column was a test row, same reasoning as
// scripts/strip-coords.mjs. New cases are marked by the server when it runs with
// RS_DEMO=1 (see DEMO in index.js), so switching the flag off at the pilot does
// not retroactively claim old test data was real.
try {
  db.exec('ALTER TABLE cases ADD COLUMN demo INTEGER DEFAULT 0');
  db.exec('UPDATE cases SET demo=1');
} catch { /* exists */ }
// 5-digit PIN (scrypt hash) + rejoin key (sha256) — link/QR + PIN recovers a case
try { db.exec('ALTER TABLE cases ADD COLUMN pin_hash TEXT'); } catch { /* exists */ }
try { db.exec('ALTER TABLE cases ADD COLUMN rejoin_hash TEXT'); } catch { /* exists */ }
// document classification: bescheid | ladung | verfahrensanordnung | zustellung | sonstiges
try { db.exec('ALTER TABLE events ADD COLUMN doc_type TEXT'); } catch { /* exists */ }
// --- Redactable events (payload_v = 2) --------------------------------------
// Everything private about an event (GPS, note, document name/mime/type) lives
// in ONE sealed blob, `priv`, encrypted with the case DEK. The plaintext
// columns are only still here to read rows written before this change.
//
// The chain no longer hashes the private values themselves. It hashes a
// commitment: priv_commit = sha256(priv_salt + canonical private JSON), and the
// salt and commitment stay in the clear. That is what makes erasure and tamper
// evidence compatible instead of a trade-off:
//   * the commitment reveals nothing (32 bytes of random salt in front of it
//     kills the "was this person at Traiskirchen?" dictionary attack),
//   * every event of an erased case still recomputes to its stored hash forever,
//     because the payload only ever contained the commitment,
//   * and the owner (or a court holding the export) can still prove what a
//     redacted value was: reveal salt + values and recompute the commitment.
// Version-1 rows keep the old plaintext recipe; see /api/export.
try { db.exec('ALTER TABLE events ADD COLUMN priv BLOB'); } catch { /* exists */ }
try { db.exec('ALTER TABLE events ADD COLUMN priv_salt TEXT'); } catch { /* exists */ }
try { db.exec('ALTER TABLE events ADD COLUMN priv_commit TEXT'); } catch { /* exists */ }
try { db.exec('ALTER TABLE events ADD COLUMN payload_v INTEGER DEFAULT 1'); } catch { /* exists */ }
// Peppered ~100m location cell, for the anti-sybil clone scan only. The scan
// needs to notice "twelve new cases checked in from one spot within ten
// minutes"; it does not need to know the spot. sha256(daily pepper + rounded
// cell) supports that equality test and nothing else, and goes un-invertible
// with the pepper after 7 days.
try { db.exec('ALTER TABLE events ADD COLUMN cell_hash TEXT'); } catch { /* exists */ }
// Set at erasure time on rows that HAD private content. Once the ciphertext is
// dropped, "empty" and "emptied" are otherwise indistinguishable, and the
// difference matters: a timeline that quietly shows a check-in with no position
// looks like sloppy data, where the truth is that the person exercised a right.
try { db.exec('ALTER TABLE events ADD COLUMN redacted INTEGER DEFAULT 0'); } catch { /* exists */ }
// Pre-printed invite QR codes (govt/NGO sticker batches). Each row is a one-time
// first-login link: inert until claimed, then its key becomes the case's rejoin key.
// We store only the hash; the plain key exists only on the printed sticker.
// Deliberately NO anon_id column: the server never links sticker batches to cases.
db.exec(`CREATE TABLE IF NOT EXISTS invites (
  key_hash TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  label TEXT,
  created_at TEXT NOT NULL,
  claimed_at TEXT
)`);
// sticker number within the batch (printed on the sticker) so staff can see
// which physical stickers were used without the server knowing the keys
try { db.exec('ALTER TABLE invites ADD COLUMN idx INTEGER'); } catch { /* exists */ }
// --- Community-proposed centres ---
// The seeded list can never be complete (new container villages appear, private
// quarters, hotels). Anyone with a case can propose the place they are actually
// in; the entry stays 'proposed' (visible, marked, not counted in public
// figures) until either staff approve it or enough independent people confirm
// it from the same physical spot.
try { db.exec("ALTER TABLE centers ADD COLUMN status TEXT NOT NULL DEFAULT 'confirmed'"); } catch { /* exists */ }
try { db.exec('ALTER TABLE centers ADD COLUMN created_at TEXT'); } catch { /* exists */ }
// Confirmations are stored as sha256(center_id + '|' + anon_id): enough to stop
// one person confirming twice, but the row cannot be read back to a case id.
db.exec(`CREATE TABLE IF NOT EXISTS center_confirmations (
  center_id INTEGER NOT NULL REFERENCES centers(id),
  voter_hash TEXT NOT NULL,
  ts TEXT NOT NULL,
  PRIMARY KEY (center_id, voter_hash)
)`);

// --- Sybil resistance signals (see server/sybil.js) ---
// origin: 'invite' (staff sticker, strongest) | 'self'
// ip_hash: sha256(daily rotating pepper + ip). The pepper is deleted after 7
// days, after which the value is un-relatable to any IP and is nulled anyway.
// pow_bits: difficulty of the proof-of-work solved at registration.
// flagged/flag_reason: set by the correlation scan (IP-day bursts, GPS/time clones).
try { db.exec("ALTER TABLE cases ADD COLUMN origin TEXT DEFAULT 'self'"); } catch { /* exists */ }
try { db.exec('ALTER TABLE cases ADD COLUMN ip_hash TEXT'); } catch { /* exists */ }
try { db.exec('ALTER TABLE cases ADD COLUMN pow_bits INTEGER DEFAULT 0'); } catch { /* exists */ }
try { db.exec('ALTER TABLE cases ADD COLUMN flagged INTEGER DEFAULT 0'); } catch { /* exists */ }
try { db.exec('ALTER TABLE cases ADD COLUMN flag_reason TEXT'); } catch { /* exists */ }
// Daily peppers for IP hashing. Rows older than 7 days are deleted, which makes
// old ip_hash values permanently un-invertible even by the operator.
db.exec(`CREATE TABLE IF NOT EXISTS ip_peppers (
  day TEXT PRIMARY KEY,
  pepper TEXT NOT NULL
)`);
// Device anchors: how many registrations one browser profile has already paid
// for. Not a fingerprint — the value is a random number the browser made up
// about itself, peppered like an IP and dropped after two days. It is never
// written next to a case, so it cannot re-identify anyone; it only makes the
// second, third, tenth registration from the same device progressively costly.
db.exec(`CREATE TABLE IF NOT EXISTS device_anchors (
  anchor_hash TEXT NOT NULL,
  ts TEXT NOT NULL
)`);
db.exec('CREATE INDEX IF NOT EXISTS idx_anchor ON device_anchors(anchor_hash, ts)');
// Staff keys: bearer credentials for govt/NGO staff endpoints (invite batches).
// Only hashes are stored; a bootstrap key is generated on first start (see index.js).
db.exec(`CREATE TABLE IF NOT EXISTS staff_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked INTEGER DEFAULT 0
)`);
// --- Family / household links (see server/family.js) ---
// A household groups cases that travel together. It is deliberately a flat,
// consent-based set, NOT a tree with an owner: no member can add, read more of,
// or block another member. The only asymmetric relation is a 'dependent' (a
// small child with no phone of their own), which is capped and can always be
// handed over to the person themselves.
db.exec(`CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  invite_hash TEXT,             -- sha256 of the current join code (single use)
  invite_exp TEXT               -- ISO expiry; join codes are short-lived on purpose
)`);
db.exec(`CREATE TABLE IF NOT EXISTS household_members (
  anon_id TEXT PRIMARY KEY REFERENCES cases(anon_id),
  household_id TEXT NOT NULL REFERENCES households(id),
  role TEXT NOT NULL DEFAULT 'adult',   -- adult | dependent
  guardian_id TEXT,                     -- set only for dependents
  joined_at TEXT NOT NULL
)`);
db.exec('CREATE INDEX IF NOT EXISTS idx_hm_household ON household_members(household_id)');

db.exec(`CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  anon_id TEXT NOT NULL REFERENCES cases(anon_id),
  due_ts TEXT NOT NULL,         -- when the interview / deadline is
  title TEXT NOT NULL,          -- e.g. 'BFA interview', 'appeal deadline'
  created_at TEXT NOT NULL,
  done INTEGER DEFAULT 0
)`);
// Appointment titles are prose the person typed ("BFA interview", sometimes a
// lawyer's name), so they are sealed with the case DEK like a note. The column
// keeps its name; new rows hold ciphertext.
try { db.exec('ALTER TABLE appointments ADD COLUMN sealed INTEGER DEFAULT 0'); } catch { /* exists */ }

// --- Per-case data-encryption keys (crypto-shredding) ------------------------
// One random DEK per case, stored ONLY wrapped by the KEK derived from the
// master key in keys.json. Article 17 erasure deletes this row: the GPS points,
// notes, document bytes and appointment titles of that case then cannot be read
// by anyone, including us, including from last night's backup. Blanking columns
// in the live database cannot make that claim, because backups keep the
// plaintext; this can.
db.exec(`CREATE TABLE IF NOT EXISTS case_keys (
  anon_id TEXT PRIMARY KEY REFERENCES cases(anon_id),
  wrapped BLOB NOT NULL,
  created_at TEXT NOT NULL
)`);
// Erasure receipt: what was destroyed and when, for the person and for a
// supervisory authority. Deliberately holds no personal data — only counts, so
// it can be kept forever without keeping anything about anybody.
db.exec(`CREATE TABLE IF NOT EXISTS erasures (
  anon_id TEXT PRIMARY KEY REFERENCES cases(anon_id),
  ts TEXT NOT NULL,
  events_sealed INTEGER NOT NULL,
  docs_destroyed INTEGER NOT NULL,
  appts_destroyed INTEGER NOT NULL,
  codes_revoked INTEGER NOT NULL,
  key_destroyed INTEGER NOT NULL DEFAULT 1
)`);

const seeded = db.prepare('SELECT COUNT(*) c FROM centers').get().c;
if (!seeded) {
  const ins = db.prepare(
    'INSERT INTO centers (country,name,type,operator,lat,lon,notes) VALUES (?,?,?,?,?,?,?)');
  const at = [
    ['AT','Erstaufnahmestelle Ost – Traiskirchen','reception','BBU GmbH',48.0117,16.2925,'Main federal initial reception centre, Lower Austria'],
    ['AT','Erstaufnahmestelle West – Thalham','reception','BBU GmbH',47.9366,13.4899,'St. Georgen im Attergau, Upper Austria'],
    ['AT','Erstaufnahmestelle Flughafen – Schwechat','reception','BBU GmbH',48.1103,16.5697,'Airport procedure centre, Vienna Airport'],
    ['AT','Anhaltezentrum Vordernberg','detention','BMI / municipality',47.4890,14.9970,'Dedicated pre-deportation detention centre (Schubhaft), Styria'],
    ['AT','Polizeianhaltezentrum Hernalser Gürtel','detention','BMI',48.2167,16.3333,'Police detention centre used for Schubhaft, Vienna'],
    ['AT','Polizeianhaltezentrum Rossauer Lände','detention','BMI',48.2222,16.3672,'Police detention centre, Vienna'],
    ['AT','Polizeianhaltezentrum Salzburg','detention','BMI',47.8095,13.0550,'Police detention centre, Salzburg'],
    ['AT','Polizeianhaltezentrum Innsbruck','detention','BMI',47.2692,11.4041,'Police detention centre, Tyrol'],
    ['AT','Polizeianhaltezentrum Graz','detention','BMI',47.0707,15.4395,'Police detention centre, Styria'],
    ['AT','Polizeianhaltezentrum Klagenfurt','detention','BMI',46.6247,14.3053,'Police detention centre, Carinthia'],
    ['AT','Bundesbetreuungseinrichtung Fieberbrunn','federal_care',"BBU GmbH",47.4767,12.5428,'Federal care facility, Tyrol'],
    ['AT','Bundesbetreuungseinrichtung Ossiach','federal_care','BBU GmbH',46.6742,13.9872,'Federal care facility, Carinthia'],
    ['AT','Bundesbetreuungseinrichtung Bad Kreuzen','federal_care','BBU GmbH',48.2589,14.7900,'Federal care facility, Upper Austria'],
    ['AT','Bundesbetreuungseinrichtung Steinhaus am Semmering','federal_care','BBU GmbH',47.6360,15.7830,'Federal care facility, Styria'],
    ['AT','Rückkehrberatungseinrichtung Schwechat','federal_care','BBU GmbH',48.1400,16.4700,'Return counselling facility, Lower Austria'],
    ['AT','Containerdorf Flughafen Wien-Schwechat (Cargo Nord)','federal_care','Land NÖ / Flughafen Wien AG / Rotes Kreuz NÖ',48.1246,16.5405,'Container-only facility for ~400 asylum seekers on the Cargo Nord site next to Vienna International Airport (VIE), near the B9'],
    ['AT','Containerdorf Kufstein (Münchner Straße)','federal_care','Land Tirol',47.5786,12.1650,'Container village for up to 150 asylum seekers, Kufstein, Tyrol'],
    ['AT','Containerdorf Innsbruck-West','federal_care','Land Tirol',47.2600,11.3400,'Planned container village in the west of Innsbruck, Tyrol'],
    ['AT','Containerdorf Potzneusiedl (A6 Rastplatz)','federal_care','BMI / Arbeiter Samariter Bund',48.0230,16.9560,'Federal container facility on the A6 rest-stop parking lot, Burgenland'],
  ];
  const tx = db.transaction(rows => rows.forEach(r => ins.run(...r)));
  tx(at);
}

export function sha256(s) { return crypto.createHash('sha256').update(s).digest('hex'); }

// --- Who is reading? ---------------------------------------------------------
//
// Every request runs inside an access context. It says which credential is
// currently opening private data, and it is the input to the access ledger
// below. The default is deliberately the *worst* case: a code path that unseals
// data without declaring a credential is recorded as an operator read, so the
// failure mode of forgetting to set the context is an extra visible entry, not a
// silent one.
const accessCtx = new AsyncLocalStorage();
const DEFAULT_CTX = { via: 'operator', key_ref: OPERATOR_KEY_REF, action: 'case' };

export function withAccess(ctx, fn) {
  return accessCtx.run({ ...DEFAULT_CTX, ...ctx }, fn);
}
// Handlers narrow the context as soon as they know who is asking (auth() ->
// owner, consentAccess() -> that share code). Mutating the current store rather
// than nesting a run() keeps this a one-liner inside existing functions.
export function setAccess(patch) {
  const s = accessCtx.getStore();
  if (s) Object.assign(s, patch);
  return s;
}
export function currentAccess() { return accessCtx.getStore() || DEFAULT_CTX; }

// --- The access ledger -------------------------------------------------------
//
// The old privacy notice said: the operator *could* read your data, but does
// not, and share-code reads are logged for you. Half of that was a promise and
// the other half was a log line we could have deleted.
//
// Now every read of private data by anyone other than the case owner appends an
// `access` event to that case's own hash chain. Consequences, in order of
// importance:
//   * the person sees it, in the timeline they already read, next to their
//     check-ins - not in a settings screen nobody opens;
//   * it cannot be removed afterwards without breaking the chain, and the chain
//     is verifiable by the person, by their lawyer and by the public
//     (GET /api/audit/<id>). Deleting the entry is detectable; so is inserting
//     or reordering one;
//   * it names the *key*, not the reader: 'K-3F9A' for a share code the person
//     issued, 'OP-1B7C' for the operator's own key. A key reference is safe to
//     display, print and cite, and useless for opening anything.
//
// What it cannot do: an operator with the database file and keys.json can read
// ciphertext outside this process, and no log inside the process would see that.
// That is stated plainly in the privacy notice instead of being papered over.
// What this does buy is that every *product* path - the API, the admin story,
// any future support tool that goes through this module - is on the record, and
// a missing record is provable rather than deniable.
//
// Repeats collapse: the same key doing the same kind of read again inside this
// window adds nothing. A lawyer clicking through eleven documents is one entry,
// not eleven, because a timeline nobody can read is a transparency measure that
// failed.
const ACCESS_WINDOW_MS = Number(process.env.RS_ACCESS_WINDOW_MS ?? 15 * 60_000);

// The machine form written into the chain. Fixed and parseable, translated on the
// client (the stored text is never rewritten, like every other chain note).
export const accessNote = (via, key_ref, action) =>
  `access via=${via} key=${key_ref || '-'} action=${action}`;
export const parseAccessNote = (note) => {
  const m = /^access via=(\S+) key=(\S+) action=(\S+)$/.exec(note || '');
  return m ? { via: m[1], key_ref: m[2] === '-' ? null : m[2], action: m[3] } : null;
};

function recordAccess(anonId) {
  const ctx = currentAccess();
  // The owner reading their own case is not third-party access, and logging it
  // would bury the entries that matter under one per screen opened.
  if (ctx.via === 'owner' || ctx.via === 'write') return;
  const via = ctx.via, key_ref = ctx.key_ref || null, action = ctx.action || 'case';
  const now = new Date();
  // access_log is the plaintext index behind this window check and behind the
  // "who opened my case" list, and it holds the key *reference*, never the share
  // code itself: a table full of live credentials is a table worth stealing.
  // It is also not the record of authority -- erasure deletes it -- which is why
  // the record that counts is the chained event below.
  const last = db.prepare(`SELECT ts FROM access_log
    WHERE anon_id=? AND via=? AND IFNULL(key_ref,'')=IFNULL(?,'') AND action=?
    ORDER BY id DESC LIMIT 1`).get(anonId, via, key_ref, action);
  db.prepare('INSERT INTO access_log (anon_id, code, ts, action, via, key_ref) VALUES (?,?,?,?,?,?)')
    .run(anonId, key_ref || '-', now.toISOString(), action, via, key_ref);
  if (last && now - Date.parse(last.ts) < ACCESS_WINDOW_MS) return;
  // The facts go into the sealed, committed half of the event, so the chain
  // covers them, AND into three plaintext columns, so they survive erasure (see
  // the migration note above). The 'write' context guards re-entry, because
  // appending needs the case key.
  withAccess({ via: 'write' }, () => appendEvent({
    anon_id: anonId, kind: 'access', note: accessNote(via, key_ref, action),
    acc: { via, key_ref, action },
  }));
}

// --- Case keys ---------------------------------------------------------------
// dekFor returns null once a case has been erased. Every caller has to handle
// that: "the key is gone" is a normal, permanent state, not a failure.
const keyRow = db.prepare('SELECT wrapped FROM case_keys WHERE anon_id=?');
export function createCaseKey(anonId) {
  const dek = newDek();
  db.prepare('INSERT OR REPLACE INTO case_keys (anon_id, wrapped, created_at) VALUES (?,?,?)')
    .run(anonId, wrapDek(anonId, dek), new Date().toISOString());
  return dek;
}
export function dekFor(anonId) {
  const r = keyRow.get(anonId);
  if (!r) return null;
  const dek = unwrapDek(anonId, r.wrapped);
  // Unwrapping a case key is the single choke point through which every note,
  // document byte and appointment title in this application passes. Putting the
  // ledger here rather than in each handler means a new endpoint, a support
  // script or a debug route cannot read a case *without* being recorded: there
  // is no second way to the plaintext inside this process.
  if (dek) recordAccess(anonId);
  return dek;
}
// Cases that predate wrapped keys get one on first write, so they gain
// shreddable erasure for everything they do from now on. An erased case never
// gets a new key: after the shredding, the tombstone is all there is, and
// handing it a fresh key would quietly re-open the case for new private data.
const erasedStmt = db.prepare('SELECT erased FROM cases WHERE anon_id=?');
export function ensureCaseKey(anonId) {
  const dek = dekFor(anonId);
  if (dek) return dek;
  if (keyRow.get(anonId)) return null;              // row exists but unwrappable
  if (erasedStmt.get(anonId)?.erased) return null;  // shredded: stays shredded
  return createCaseKey(anonId);
}

// The private half of an event, in a fixed key order. Both the sealed blob and
// the commitment are computed from exactly this string, so a verifier needs no
// knowledge of our storage layout — just this recipe.
function privJson(e) {
  return JSON.stringify({
    lat: e.lat ?? null, lon: e.lon ?? null, note: e.note ?? null,
    doc_name: e.doc_name ?? null, doc_mime: e.doc_mime ?? null, doc_type: e.doc_type ?? null,
  });
}

// Seal the private half and commit to it. Shared by appendEvent and by the
// migration that pulls legacy plaintext rows under a key, so both produce the
// same on-disk shape and the same opening recipe.
export function sealPriv(dek, e, anonId, ts) {
  const plain = privJson(e);
  const empty = plain === privJson({});
  const priv_salt = crypto.randomBytes(32).toString('hex');
  return {
    priv: empty || !dek ? null : seal(dek, Buffer.from(plain, 'utf8'), `${anonId}|${ts}`),
    priv_salt,
    priv_commit: sha256(priv_salt + plain),
    empty,
  };
}

export function appendEvent(e) {
  // Writing is not reading. Appending needs the case key (to seal the private
  // half), and without this every registration and every check-in would put an
  // "someone opened your case" entry in the timeline of the person who was
  // sitting there typing it.
  return withAccess({ via: 'write' }, () => appendEventInner(e));
}

function appendEventInner(e) {
  const last = db.prepare('SELECT hash FROM events WHERE anon_id=? ORDER BY seq DESC LIMIT 1')
    .get(e.anon_id);
  const prev_hash = last ? last.hash : 'GENESIS';
  const ts = new Date().toISOString();

  // Seal the private half under the case DEK and commit to it in the clear.
  const plain = privJson(e);
  const empty = plain === privJson({});
  // Only reach for a key when there is actually something to seal: an 'erased'
  // or 'consent' event has no private half and must not resurrect a key.
  const dek = empty && !e.doc_blob ? null : ensureCaseKey(e.anon_id);
  const { priv, priv_salt, priv_commit } = sealPriv(dek, e, e.anon_id, ts);
  const doc_blob = e.doc_blob && dek
    ? seal(dek, e.doc_blob, `${e.anon_id}|${ts}|doc`) : null;

  const payload = JSON.stringify({
    anon_id: e.anon_id, ts, kind: e.kind, status: e.status ?? null,
    center_id: e.center_id ?? null, priv_commit,
  });
  const hash = sha256(prev_hash + payload);
  const info = db.prepare(`INSERT INTO events
    (anon_id,ts,kind,status,center_id,priv,priv_salt,priv_commit,payload_v,cell_hash,doc_blob,
     acc_via,acc_key_ref,acc_action,prev_hash,hash)
    VALUES (@anon_id,@ts,@kind,@status,@center_id,@priv,@priv_salt,@priv_commit,2,@cell_hash,@doc_blob,
     @acc_via,@acc_key_ref,@acc_action,@prev_hash,@hash)`)
    .run({
      anon_id: e.anon_id, ts, kind: e.kind, status: e.status ?? null,
      center_id: e.center_id ?? null, priv, priv_salt, priv_commit,
      cell_hash: e.cell_hash ?? null, doc_blob,
      // Only set on 'access' events, and readable after erasure on purpose.
      acc_via: e.acc?.via ?? null, acc_key_ref: e.acc?.key_ref ?? null,
      acc_action: e.acc?.action ?? null,
      prev_hash, hash,
    });
  // seq is returned so the client can point at the row it just created (the
  // check-in receipt highlights it in the timeline).
  return { ts, hash, seq: Number(info.lastInsertRowid) };
}

// Reading an event back: unseal v2, fall back to the legacy plaintext columns,
// and return nulls when the key is gone. Callers get one shape either way.
export function readPriv(row, dek) {
  // A migrated v1 row carries its private half in `priv` like a v2 row; only its
  // *hash recipe* stays v1. So unseal whenever there is something sealed.
  if (row.payload_v !== 2 && !row.priv) {
    return {
      lat: row.lat ?? null, lon: row.lon ?? null, note: row.note ?? null,
      doc_name: row.doc_name ?? null, doc_mime: row.doc_mime ?? null,
      doc_type: row.doc_type ?? null, redacted: !!row.redacted,
    };
  }
  const blank = { lat: null, lon: null, note: null, doc_name: null, doc_mime: null, doc_type: null };
  // An access record is about the operator and the keyholders, not about the
  // person, so erasure does not take it with it: the readable copy lives in
  // plaintext columns and is reconstructed here in the exact form it was sealed
  // and committed in. Anyone can still check that against priv_commit, so this
  // fallback cannot be used to rewrite history -- only to keep it after erasure.
  if (row.kind === 'access' && row.acc_via) {
    return { ...blank, note: accessNote(row.acc_via, row.acc_key_ref, row.acc_action),
      redacted: false };
  }
  if (row.redacted) return { ...blank, redacted: true };
  if (!row.priv) return { ...blank, redacted: false };
  if (!dek) return { ...blank, redacted: true };   // key destroyed: erased
  const out = open(dek, row.priv, `${row.anon_id}|${row.ts}`, row.anon_id);
  if (!out) return { ...blank, redacted: true };
  return { ...blank, ...JSON.parse(out.toString('utf8')), redacted: false };
}

// Verifies the stored commitment against revealed values — the mechanism that
// lets an erased or redacted event still be proven in court by the person who
// kept their own copy.
export function checkCommit(row, values) {
  return !!row.priv_salt && sha256(row.priv_salt + privJson(values)) === row.priv_commit;
}

export { seal, open, dekFor as caseDek };

export default db;
