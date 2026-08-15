// --- Family / household links ------------------------------------------------
//
// Purpose: a family is transferred, detained or released as a unit, but each
// member is a separate anonymous case. Without a link, nobody can show that the
// four cases moved together, and a mother cannot keep her toddler's history at
// all. Family linking fixes that while keeping every person individually
// anonymous.
//
// Design rules, all of them defensive:
//
//  1. NO EXTRA VISIBILITY. What a member sees about the others is exactly what
//     the public table already shows (id, status, centre, last-seen day). No
//     GPS, no notes, no documents, no appointments. Linking reveals the
//     grouping and nothing else, so a household can never be used to watch
//     someone.
//  2. CONSENT IN PERSON, SHORT-LIVED. Joining needs a single-use code that
//     expires in 10 minutes and must be typed by the joiner. Nobody can be
//     added to a household in their absence.
//  3. EXIT IS UNILATERAL AND INSTANT. Any member leaves alone, without asking,
//     and immediately stops being visible to the rest. There is no owner, no
//     admin, no approval, nothing to block an exit with. This is the single
//     most important property against a smuggler or an abusive relative.
//  4. SMALL AND CAPPED. Max 8 members, max 4 dependents per guardian, at most
//     one household per case, at most 10 join codes per hour and 5 join
//     attempts per hour. A household is a
//     family, never a fleet of 60 people under one handler.
//  5. NO TRUST TRANSFER. Membership never upgrades a case's trust tier, so a
//     single staff-issued sticker cannot legitimise seven invented relatives.
//     The one exception is a dependent, capped and bounded by the guardian's
//     own tier (a small child cannot earn 'active' by using an app they do not
//     have).
//  6. GUARDIANSHIP IS AUDITED AND REVERSIBLE. Everything a guardian does for a
//     dependent is written into the dependent's own hash chain marked as acted
//     by a guardian, and the dependent can be released to self-custody with a
//     fresh token and PIN that the guardian does not know and cannot undo.
//
// Against sybil detection: a household counts as ONE creator in the burst scan,
// so a real family of six registering in one hour behind one camp NAT is not
// flagged. The size cap bounds the shielding a fake "family" could buy, and
// every member still pays the escalating proof of work individually.

import crypto from 'node:crypto';
import db, { sha256, appendEvent } from './db.js';

export const MAX_MEMBERS = 8;
export const MAX_DEPENDENTS = 4;
const CODE_TTL_MS = 10 * 60_000;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // confusion-free, as elsewhere

const iso = () => new Date().toISOString();
const code6 = () => Array.from({ length: 6 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

export function membership(anonId) {
  return db.prepare('SELECT * FROM household_members WHERE anon_id=?').get(anonId) || null;
}

export function members(householdId) {
  return db.prepare('SELECT * FROM household_members WHERE household_id=? ORDER BY joined_at').all(householdId);
}

export function householdOf(anonId) {
  const m = membership(anonId);
  return m ? m.household_id : null;
}

// Public-level view of one member: deliberately identical in kind to what
// /api/public already publishes about that case. Nothing private leaks sideways.
function memberView(m, self) {
  const last = db.prepare(`SELECT ts, status, center_id FROM events
    WHERE anon_id=? AND kind IN ('checkin','registered') ORDER BY seq DESC LIMIT 1`).get(m.anon_id);
  const center = last?.center_id
    ? db.prepare('SELECT name FROM centers WHERE id=?').get(last.center_id)?.name ?? null
    : null;
  return {
    anon_id: m.anon_id,
    role: m.role,
    is_self: m.anon_id === self,
    my_dependent: m.role === 'dependent' && m.guardian_id === self,
    status: last?.status ?? null,
    center,
    last_seen_day: last?.ts ? last.ts.slice(0, 10) : null, // day precision only
    joined_at: m.joined_at,
  };
}

export function view(anonId) {
  const m = membership(anonId);
  if (!m) return null;
  const rows = members(m.household_id).map(x => memberView(x, anonId));
  return {
    household_id: m.household_id,
    role: m.role,
    members: rows,
    max_members: MAX_MEMBERS,
    dependents_left: MAX_DEPENDENTS - rows.filter(r => r.my_dependent).length,
  };
}

export function create(anonId) {
  if (membership(anonId)) return { error: 'already in a family', code: 'already_in_a_family' };
  const id = 'HH-' + crypto.randomBytes(6).toString('base64url');
  db.transaction(() => {
    db.prepare('INSERT INTO households (id, created_at) VALUES (?,?)').run(id, iso());
    db.prepare('INSERT INTO household_members (anon_id, household_id, role, joined_at) VALUES (?,?,?,?)')
      .run(anonId, id, 'adult', iso());
  })();
  // The case's own chain records that it joined a family, but not with whom:
  // the chain is publicly auditable, so it must not become a relationship graph.
  appendEvent({ anon_id: anonId, kind: 'family', note: 'family created' });
  return { household_id: id };
}

const codeHits = new Map(); // anon_id -> [timestamps]
function codeRateLimited(anonId) {
  const now = Date.now();
  const hits = (codeHits.get(anonId) || []).filter(t => now - t < 3600_000);
  if (hits.length >= 10) { codeHits.set(anonId, hits); return true; }
  hits.push(now); codeHits.set(anonId, hits);
  if (codeHits.size > 10000) codeHits.clear();
  return false;
}

// One live code per household, single use, 10 minutes. Shown on the screen of a
// member who is standing next to the person joining.
export function issueCode(anonId) {
  const m = membership(anonId);
  if (!m) return { error: 'not in a family', code: 'not_in_a_family' };
  if (m.role !== 'adult') return { error: 'only adult members can invite', code: 'only_adult_members_can_invite' };
  if (members(m.household_id).length >= MAX_MEMBERS) return { error: 'family is full', code: 'family_is_full' };
  if (codeRateLimited(anonId)) return { error: 'too many codes, try again later', code: 'too_many_codes_try_again_later' };
  const code = code6();
  const expires_at = new Date(Date.now() + CODE_TTL_MS).toISOString();
  db.prepare('UPDATE households SET invite_hash=?, invite_exp=? WHERE id=?')
    .run(sha256(code), expires_at, m.household_id);
  return { code, expires_at };
}

export function join(anonId, code) {
  if (membership(anonId)) return { error: 'already in a family', code: 'already_in_a_family' };
  const hh = db.prepare('SELECT * FROM households WHERE invite_hash=?').get(sha256(String(code || '').toUpperCase()));
  if (!hh) return { error: 'unknown or used code', code: 'unknown_or_used_code' };
  if (!hh.invite_exp || hh.invite_exp < iso()) return { error: 'code expired', code: 'code_expired' };
  if (members(hh.id).length >= MAX_MEMBERS) return { error: 'family is full', code: 'family_is_full' };
  db.transaction(() => {
    db.prepare('INSERT INTO household_members (anon_id, household_id, role, joined_at) VALUES (?,?,?,?)')
      .run(anonId, hh.id, 'adult', iso());
    // burn the code: single use
    db.prepare('UPDATE households SET invite_hash=NULL, invite_exp=NULL WHERE id=?').run(hh.id);
  })();
  appendEvent({ anon_id: anonId, kind: 'family', note: 'joined a family' });
  return view(anonId);
}

// Unilateral exit. No confirmation from anyone, no notice, no trace left for
// the others. A guardian who leaves takes their dependents with them, because a
// dependent without its guardian would be a case nobody can reach.
export function leave(anonId) {
  const m = membership(anonId);
  if (!m) return { error: 'not in a family', code: 'not_in_a_family' };
  const del = db.prepare('DELETE FROM household_members WHERE anon_id=?');
  db.transaction(() => {
    if (m.role === 'adult') {
      for (const d of db.prepare('SELECT anon_id FROM household_members WHERE guardian_id=?').all(anonId)) del.run(d.anon_id);
    }
    del.run(anonId);
    const rest = members(m.household_id);
    if (!rest.length) db.prepare('DELETE FROM households WHERE id=?').run(m.household_id);
    else db.prepare('UPDATE households SET invite_hash=NULL, invite_exp=NULL WHERE id=?').run(m.household_id);
  })();
  appendEvent({ anon_id: anonId, kind: 'family', note: 'left a family' });
  return { ok: true };
}

// Attach a newly registered case as a dependent (a child with no phone). The
// case itself is created by the caller in index.js with a full proof of work, so
// this is not a free path to extra cases.
export function attachDependent(guardianId, childId) {
  const g = membership(guardianId);
  if (!g) return { error: 'not in a family', code: 'not_in_a_family' };
  if (g.role !== 'adult') return { error: 'dependents cannot have dependents', code: 'dependents_cannot_have_dependents' };
  const rows = members(g.household_id);
  if (rows.length >= MAX_MEMBERS) return { error: 'family is full', code: 'family_is_full' };
  if (rows.filter(r => r.guardian_id === guardianId).length >= MAX_DEPENDENTS) return { error: 'too many dependents', code: 'too_many_dependents' };
  db.prepare('INSERT INTO household_members (anon_id, household_id, role, guardian_id, joined_at) VALUES (?,?,?,?,?)')
    .run(childId, g.household_id, 'dependent', guardianId, iso());
  return { ok: true };
}

// A guardian may act for their own dependents only, and every such act is
// written into the dependent's chain as guardian-made, so the record can never
// pretend the child did it.
export function guards(guardianId, childId) {
  const m = membership(childId);
  return !!m && m.role === 'dependent' && m.guardian_id === guardianId;
}

// Handing a dependent over to themselves: new token, new PIN, guardianship
// dropped. The guardian cannot reverse this and does not learn the new secrets
// unless the person shows them.
export function releaseDependent(childId) {
  db.prepare("UPDATE household_members SET role='adult', guardian_id=NULL WHERE anon_id=?").run(childId);
  appendEvent({ anon_id: childId, kind: 'family', note: 'released to self-custody' });
  return { ok: true };
}

// For the sybil scan: which household a case belongs to, so one family counts as
// one creator rather than six suspicious strangers.
export function householdMap() {
  const m = new Map();
  for (const r of db.prepare('SELECT anon_id, household_id, role, guardian_id FROM household_members').all()) m.set(r.anon_id, r);
  return m;
}
