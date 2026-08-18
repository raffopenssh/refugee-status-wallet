// --- Sybil resistance -------------------------------------------------------
//
// Threat: one bored person in a waiting room creates hundreds of fake cases and
// poisons the public numbers. We cannot ask for names or papers (that is the
// whole point of the project), so instead fakes are made (a) expensive to
// create, (b) worthless once created, and (c) detectable in bulk.
//
//  1. COST      proof-of-work per registration, difficulty escalating with the
//               number of registrations recently seen from the same network.
//               One case: about a second on a cheap phone. The tenth from the
//               same network: minutes. Two hundred: hopeless.
//  2. WORTH     public numbers are trust-weighted. A brand-new self-made case is
//               'new' and is excluded from headline statistics until it is
//               corroborated by behaviour over real time (check-ins on several
//               distinct days, documents, appointments) or was created from a
//               staff-issued invite sticker ('verified').
//  3. DETECTION correlation scan over signals a mass-creator cannot avoid:
//               same network on the same day, near-identical GPS cell and
//               minute. Clusters are flagged and drop out of the aggregates.
//
// Privacy: no raw IP is ever stored. We store sha256(daily pepper + ip); the
// pepper is deleted after 7 days, which makes old values permanently
// un-invertible, and the column itself is nulled at the same age. GPS is only
// ever compared inside the server; the scan publishes counts, never coordinates.

import crypto from 'node:crypto';
import db, { sha256 } from './db.js';
import { householdMap } from './family.js';

const DAY = 864e5;

// --- peppered, expiring IP hashes ---
export function ipHash(ip) {
  const day = new Date().toISOString().slice(0, 10);
  return sha256(pepperFor(day) + '|' + String(ip || ''));
}

// Retired. The clone scan used a peppered ~110 m location cell, which meant a
// check-in had to send coordinates for the scan to exist at all. It no longer
// does (see /api/checkin), so the scan keys on the facility instead: it is
// already public in the case table, so using it reveals nothing new about
// anybody, and "many young cases checking into the same facility in the same ten
// minutes from the same network" is the pattern we were looking for anyway.
//
// Kept as a no-op so old callers and queued offline check-ins cannot crash, and
// so the column keeps expiring for existing rows (see forgetOldSignals).
export function cellHash() { return null; }

// Called hourly: forget peppers and hashes older than a week.
export function forgetOldSignals() {
  const cutoff = new Date(Date.now() - 7 * DAY).toISOString();
  db.prepare('DELETE FROM ip_peppers WHERE day < ?').run(cutoff.slice(0, 10));
  db.prepare('UPDATE cases SET ip_hash=NULL WHERE ip_hash IS NOT NULL AND created_at < ?').run(cutoff);
  db.prepare('DELETE FROM device_anchors WHERE ts < ?')
    .run(new Date(Date.now() - ANCHOR_DAYS * DAY).toISOString());
  // Nothing writes cell_hash any more, but rows from before that still hold one:
  // it was a signal, not a record, so it keeps dying with its pepper.
  db.prepare('UPDATE events SET cell_hash=NULL WHERE cell_hash IS NOT NULL AND ts < ?').run(cutoff);
}

// --- device anchor ----------------------------------------------------------
//
// The question "should we fingerprint devices?" has a cheap answer and an
// expensive one. The expensive one — canvas/font/UA entropy — is exactly the
// technique used to track people who are trying not to be tracked. It would
// survive our own deletion routines, it would make this app indistinguishable
// from adtech to an auditor, and it would take a lot while asking nothing. We
// do not do it.
//
// The cheap one: the browser tells us a random number it invented about itself
// (localStorage, generated silently — the user is never asked anything). It
// carries no information about the device, it dies when the app data is
// cleared, and it is worthless to anyone who steals the database. What it buys
// is that the *same* browser producing case after case pays escalating proof of
// work even from a fresh network — the hole a per-IP counter leaves open for
// anyone with mobile data and an aeroplane-mode toggle.
//
// Stored peppered and dated, never in the same row as a case, so it can never
// be used to link two cases to each other. Forgotten after 2 days.
//
// Note what is deliberately NOT built on top of this: the anchor does not feed
// the correlation scan. Flagging "these cases came from one browser" would
// require storing the anchor beside the case, i.e. exactly the linkage this
// design refuses. The anchor prices registrations; it never describes people.
const ANCHOR_DAYS = 2;
const ANCHOR_CAP = Number(process.env.RS_ANCHOR_CAP ?? 3); // max extra steps of difficulty

function pepperFor(day) {
  let row = db.prepare('SELECT pepper FROM ip_peppers WHERE day=?').get(day);
  if (!row) {
    db.prepare('INSERT OR IGNORE INTO ip_peppers (day, pepper) VALUES (?,?)')
      .run(day, crypto.randomBytes(32).toString('hex'));
    row = db.prepare('SELECT pepper FROM ip_peppers WHERE day=?').get(day);
  }
  return row.pepper;
}

const validAnchor = a => typeof a === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(a);

// One anchor hashed under every pepper still inside the window: peppers rotate
// daily, so counting across days means asking each day's hash separately.
function anchorHashes(anchor) {
  if (!validAnchor(anchor)) return [];
  const out = [];
  for (let i = 0; i < ANCHOR_DAYS; i++) {
    const day = new Date(Date.now() - i * DAY).toISOString().slice(0, 10);
    out.push(sha256(pepperFor(day) + '|a|' + anchor));
  }
  return out;
}

export function anchorCount(anchor) {
  const hs = anchorHashes(anchor);
  if (!hs.length) return 0;
  const since = new Date(Date.now() - ANCHOR_DAYS * DAY).toISOString();
  const q = db.prepare('SELECT COUNT(*) c FROM device_anchors WHERE anchor_hash=? AND ts > ?');
  return hs.reduce((n, h) => n + q.get(h, since).c, 0);
}

export function noteAnchor(anchor) {
  const hs = anchorHashes(anchor);
  if (!hs.length) return;
  db.prepare('INSERT INTO device_anchors (anchor_hash, ts) VALUES (?,?)')
    .run(hs[0], new Date().toISOString());
}

// --- proof of work ----------------------------------------------------------
// sha256(challenge + ':' + nonce) must begin with `bits` zero bits.
export const POW_BASE = Number(process.env.RS_POW_BITS ?? 14);
const POW_MAX = Number(process.env.RS_POW_MAX ?? 24);
const challenges = new Map(); // challenge -> { bits, exp }

// Difficulty grows with how many cases already came from this network today, so
// the first arrival is instant and a bulk creator hits a wall. A whole reception
// centre behind one NAT is still fine: staff invite stickers skip PoW entirely.
export function powBits(ip, anchor) {
  if (POW_BASE <= 0) return 0;
  const since = new Date(Date.now() - DAY).toISOString();
  const n = db.prepare('SELECT COUNT(*) c FROM cases WHERE ip_hash=? AND created_at > ?')
    .get(ipHash(ip), since).c;
  // The device counter bites sooner than the network counter (a shared NAT is
  // normal — an entire centre sits behind one), but it plateaus fast and low.
  // A volunteer's phone used to register a queue of arrivals is a real, common
  // workflow, and it must stay usable; the honest answer for that situation is
  // a sheet of staff invite stickers, which skip proof of work altogether.
  // Bulk fakes are ultimately stopped by being worthless (tier 'new' does not
  // count), not by making a phone unusable.
  const d = Math.min(anchorCount(anchor), ANCHOR_CAP);
  return Math.min(POW_BASE + 2 * n + 2 * d, POW_MAX);
}

export function issueChallenge(ip, anchor) {
  const challenge = crypto.randomBytes(16).toString('hex');
  const bits = powBits(ip, anchor);
  challenges.set(challenge, { bits, exp: Date.now() + 10 * 60_000 });
  if (challenges.size > 20000) for (const [k, v] of challenges) if (v.exp < Date.now()) challenges.delete(k);
  return { challenge, bits };
}

function leadingZeroBits(buf) {
  let n = 0;
  for (const b of buf) {
    if (b === 0) { n += 8; continue; }
    n += Math.clz32(b) - 24;
    break;
  }
  return n;
}

export function solvePow(challenge, bits) { // used by tests and tooling
  for (let nonce = 0; ; nonce++) {
    const h = crypto.createHash('sha256').update(`${challenge}:${nonce}`).digest();
    if (leadingZeroBits(h) >= bits) return String(nonce);
  }
}

// Consumes the challenge on success (single use).
export function checkPow(challenge, nonce) {
  if (POW_BASE <= 0) return { ok: true, bits: 0 };
  const c = challenges.get(String(challenge));
  if (!c || c.exp < Date.now()) return { ok: false, error: 'challenge expired, ask for a new one', code: 'challenge_expired_ask_for_a_new_one' };
  const h = crypto.createHash('sha256').update(`${challenge}:${nonce}`).digest();
  if (leadingZeroBits(h) < c.bits) return { ok: false, error: 'invalid proof of work', code: 'invalid_proof_of_work' };
  challenges.delete(String(challenge));
  return { ok: true, bits: c.bits };
}

// --- trust tiers ------------------------------------------------------------
// verified: created from a staff-issued invite sticker (a human handed it over)
// active:   self-created but corroborated by behaviour no bulk script produces:
//           activity on >= 3 distinct days spanning >= 7 days, or a document /
//           appointment plus activity on >= 2 distinct days
// new:      self-created, not yet corroborated (shown, but counted separately)
// flagged:  part of a detected mass-creation cluster
export const TRUST_TIERS = ['verified', 'active', 'new', 'flagged'];
export const COUNTED = new Set(['verified', 'active']); // what headline stats use

const TRUST_SQL = `
  SELECT c.anon_id, c.origin, c.flagged,
    (SELECT COUNT(DISTINCT substr(e.ts,1,10)) FROM events e
      WHERE e.anon_id=c.anon_id AND e.kind IN ('checkin','document','appointment')) AS act_days,
    (SELECT COUNT(*) FROM events e
      WHERE e.anon_id=c.anon_id AND e.kind IN ('document','appointment')) AS artefacts,
    (SELECT MIN(e.ts) FROM events e WHERE e.anon_id=c.anon_id AND e.kind='checkin') AS first_ci,
    (SELECT MAX(e.ts) FROM events e WHERE e.anon_id=c.anon_id AND e.kind='checkin') AS last_ci
  FROM cases c`;

export function tierOf(r, ctx) {
  if (r.flagged) return 'flagged';
  if (r.origin === 'invite') return 'verified';
  // A dependent (small child, no phone of their own) cannot check in on three
  // separate days by itself. It inherits its guardian's standing, never better,
  // and only up to 'active' — so a family cannot mint trust out of children.
  if (ctx?.dependentOf) {
    const g = ctx.guardianTier;
    return g === 'flagged' ? 'flagged' : g === 'new' || !g ? 'new' : 'active';
  }
  const span = r.first_ci && r.last_ci ? (Date.parse(r.last_ci) - Date.parse(r.first_ci)) / DAY : 0;
  if (r.act_days >= 3 && span >= 7) return 'active';
  if (r.artefacts > 0 && r.act_days >= 2) return 'active';
  return 'new';
}

export function trustMap() {
  const rows = db.prepare(TRUST_SQL).all();
  const hh = householdMap();
  const base = new Map();
  for (const r of rows) base.set(r.anon_id, { r, tier: tierOf(r) });
  const m = new Map();
  for (const [id, { r }] of base) {
    const link = hh.get(id);
    const guardianTier = link?.guardian_id ? base.get(link.guardian_id)?.tier : null;
    m.set(id, tierOf(r, { dependentOf: link?.role === 'dependent', guardianTier }));
  }
  return m;
}

export function trustOf(anonId) {
  const r = db.prepare(`${TRUST_SQL} WHERE c.anon_id=?`).get(anonId);
  if (!r) return null;
  const link = householdMap().get(anonId);
  if (link?.role !== 'dependent') return tierOf(r);
  const g = db.prepare(`${TRUST_SQL} WHERE c.anon_id=?`).get(link.guardian_id);
  return tierOf(r, { dependentOf: true, guardianTier: g ? tierOf(g) : null });
}

// --- correlation scan -------------------------------------------------------
// Flags cases that look like bulk creation. Deliberately conservative: a real
// reception centre shares one NAT and one GPS cell, so no single signal is
// enough. We require a same-network burst AND the absence of independent
// behaviour, or GPS+minute clones from the same network.
const BURST_MIN = Number(process.env.RS_BURST_MIN) || 6;  // cases per network per day
const CLONE_MIN = Number(process.env.RS_CLONE_MIN) || 3;  // cases per 100m cell per 10 min

export function scanSybil({ apply = true } = {}) {
  const since = new Date(Date.now() - 14 * DAY).toISOString();
  const cases = db.prepare(`
    SELECT c.anon_id, c.ip_hash, c.created_at, c.origin, c.flagged,
      (SELECT COUNT(DISTINCT substr(e.ts,1,10)) FROM events e
        WHERE e.anon_id=c.anon_id AND e.kind IN ('checkin','document','appointment')) AS act_days
    FROM cases c WHERE c.created_at > ?`).all(since);
  const flags = new Map(); // anon_id -> reason
  const hh = householdMap();
  // A family that registers together is one arrival, not six strangers: the
  // burst rule counts a household once. Households are capped at MAX_MEMBERS,
  // so this shelter is bounded and cannot hide a bulk run.
  const creatorOf = c => hh.get(c.anon_id)?.household_id || c.anon_id;

  // (a) burst: many cases from one network on one day, none of which developed
  //     independent behaviour. Invite-born cases are never flagged.
  const byNet = new Map();
  for (const c of cases) {
    if (!c.ip_hash || c.origin === 'invite') continue;
    const k = `${c.ip_hash}|${c.created_at.slice(0, 10)}`;
    if (!byNet.has(k)) byNet.set(k, []);
    byNet.get(k).push(c);
  }
  for (const group of byNet.values()) {
    const thin = group.filter(c => c.act_days < 2).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const creators = new Set(thin.map(creatorOf));
    if (creators.size < BURST_MIN) continue;
    // The first BURST_MIN-1 creators are kept: a genuine queue of arrivals is
    // not punished, only the tail of an implausible burst is set aside.
    const seen = new Set();
    for (const c of thin) {
      const k = creatorOf(c);
      if (seen.has(k)) continue;
      if (seen.size < BURST_MIN - 1) { seen.add(k); continue; }
      flags.set(c.anon_id, 'burst: same network, same day, no independent activity');
    }
  }

  // (b) place/time clones: check-ins by different cases at the same facility
  //     within the same 10-minute window from the same network. Real people in
  //     one centre do this occasionally; many young cases doing it at once is the
  //     signature of one device driving them all.
  //
  //     Keyed on the facility, not on coordinates. Check-ins no longer send a
  //     position at all, and the facility is already visible in the public case
  //     table -- so this scan is built entirely from data that is public anyway,
  //     and asks only "were these the same place at the same time", which is all
  //     it was ever allowed to know.
  const evs = db.prepare(`
    SELECT e.anon_id, e.ts, e.center_id FROM events e JOIN cases c ON c.anon_id=e.anon_id
    WHERE e.kind='checkin' AND e.center_id IS NOT NULL AND e.ts > ? AND c.origin != 'invite'`).all(since);
  const ipOf = new Map(cases.map(c => [c.anon_id, c.ip_hash]));
  const actOf = new Map(cases.map(c => [c.anon_id, c.act_days]));
  const cells = new Map();
  for (const e of evs) {
    const k = `${e.center_id}|${Math.floor(Date.parse(e.ts) / 600_000)}|${ipOf.get(e.anon_id) || '?'}`;
    if (!cells.has(k)) cells.set(k, new Set());
    cells.get(k).add(e.anon_id);
  }
  for (const ids of cells.values()) {
    if (ids.size < CLONE_MIN) continue;
    // Members of one household standing in the same queue at the same minute is
    // exactly what a family looks like; only distinct households count here.
    const creators = new Set([...ids].map(id => hh.get(id)?.household_id || id));
    if (creators.size < CLONE_MIN) continue;
    for (const id of ids) {
      if ((actOf.get(id) ?? 9) < 2) flags.set(id, 'clone: same facility, same minutes, same network as other new cases');
    }
  }

  if (apply) {
    const set = db.prepare('UPDATE cases SET flagged=1, flag_reason=? WHERE anon_id=? AND flagged=0');
    const clear = db.prepare('UPDATE cases SET flagged=0, flag_reason=NULL WHERE anon_id=?');
    db.transaction(() => {
      for (const [id, reason] of flags) set.run(reason, id);
      // Rehabilitation: a flagged case that later behaves like a real person is
      // un-flagged. Nobody is condemned forever by a heuristic.
      for (const c of cases) if (c.flagged && !flags.has(c.anon_id) && c.act_days >= 3) clear.run(c.anon_id);
    })();
  }
  return { scanned: cases.length, flagged: flags.size };
}
