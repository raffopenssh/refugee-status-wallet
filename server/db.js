import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new Database(process.env.RS_DB || path.join(__dirname, 'refugeestatus.db'));
db.pragma('journal_mode = WAL');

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
  action TEXT NOT NULL          -- case | document | export
);
`);

// guarded migrations
try { db.exec('ALTER TABLE cases ADD COLUMN erased INTEGER DEFAULT 0'); } catch { /* exists */ }
// 5-digit PIN (scrypt hash) + rejoin key (sha256) — link/QR + PIN recovers a case
try { db.exec('ALTER TABLE cases ADD COLUMN pin_hash TEXT'); } catch { /* exists */ }
try { db.exec('ALTER TABLE cases ADD COLUMN rejoin_hash TEXT'); } catch { /* exists */ }
// document classification: bescheid | ladung | verfahrensanordnung | zustellung | sonstiges
try { db.exec('ALTER TABLE events ADD COLUMN doc_type TEXT'); } catch { /* exists */ }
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

export function appendEvent(e) {
  const last = db.prepare('SELECT hash FROM events WHERE anon_id=? ORDER BY seq DESC LIMIT 1')
    .get(e.anon_id);
  const prev_hash = last ? last.hash : 'GENESIS';
  const ts = new Date().toISOString();
  const payload = JSON.stringify({
    anon_id: e.anon_id, ts, kind: e.kind, status: e.status ?? null,
    center_id: e.center_id ?? null, lat: e.lat ?? null, lon: e.lon ?? null,
    note: e.note ?? null, doc_name: e.doc_name ?? null,
    ...(e.doc_type ? { doc_type: e.doc_type } : {}), // only for new doc events; keeps old chains valid
  });
  const hash = sha256(prev_hash + payload);
  const info = db.prepare(`INSERT INTO events
    (anon_id,ts,kind,status,center_id,lat,lon,note,doc_name,doc_mime,doc_blob,doc_type,prev_hash,hash)
    VALUES (@anon_id,@ts,@kind,@status,@center_id,@lat,@lon,@note,@doc_name,@doc_mime,@doc_blob,@doc_type,@prev_hash,@hash)`)
    .run({
      anon_id: e.anon_id, ts, kind: e.kind, status: e.status ?? null,
      center_id: e.center_id ?? null, lat: e.lat ?? null, lon: e.lon ?? null,
      note: e.note ?? null, doc_name: e.doc_name ?? null, doc_mime: e.doc_mime ?? null,
      doc_blob: e.doc_blob ?? null, doc_type: e.doc_type ?? null, prev_hash, hash,
    });
  // seq is returned so the client can point at the row it just created (the
  // check-in receipt highlights it in the timeline).
  return { ts, hash, seq: Number(info.lastInsertRowid) };
}

export default db;
