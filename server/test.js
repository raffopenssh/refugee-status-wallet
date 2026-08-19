// Regression tests. Usage: npm test
// Notably guards the SQLite-specific `GROUP BY anon_id HAVING seq=MAX(seq)` idiom
// in /api/stats (bare column with GROUP BY = value from the max-seq row in SQLite).
import { test, before, after } from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = mkdtempSync(path.join(tmpdir(), 'rs-test-'));
const PORT = 18787;
const B = `http://127.0.0.1:${PORT}`;
let proc;

before(async () => {
  proc = spawn(process.execPath, ['index.js'], {
    cwd: new URL('.', import.meta.url).pathname,
    env: { ...process.env, RS_DB: path.join(dir, 'test.db'), RS_KEYS: path.join(dir, 'keys.json'), PORT: String(PORT), RS_REG_LIMIT: '100', RS_POW_BITS: '4', RS_POW_MAX: '16' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((ok, no) => {
    proc.stdout.on('data', d => d.toString().includes('api on') && ok());
    proc.on('exit', c => no(new Error('server exited ' + c)));
    setTimeout(() => no(new Error('server start timeout')), 10000);
  });
});
after(() => { proc?.kill(); rmSync(dir, { recursive: true, force: true }); });

const j = (r) => r.json();
const post = (p, body, hdrs = {}) => fetch(B + p, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...hdrs },
  body: JSON.stringify(body),
});

// Registration carries an anti-sybil proof of work (server/sybil.js). Tests run
// with a small difficulty so this stays fast while the code path is exercised.
function isSolution(challenge, nonce, bits) {
  const h = crypto.createHash('sha256').update(`${challenge}:${nonce}`).digest();
  let z = 0;
  for (const b of h) { if (b === 0) { z += 8; continue; } z += Math.clz32(b) - 24; break; }
  return z >= bits;
}
function solvePow(challenge, bits) {
  for (let nonce = 0; ; nonce++) {
    const h = crypto.createHash('sha256').update(`${challenge}:${nonce}`).digest();
    let z = 0;
    for (const b of h) { if (b === 0) { z += 8; continue; } z += Math.clz32(b) - 24; break; }
    if (z >= bits) return String(nonce);
  }
}
async function register(body = {}, device) {
  const H = device ? { 'X-Device': device } : {};
  const { challenge, bits } = await j(await fetch(B + '/api/pow', { headers: H }));
  return j(await post('/api/register', { ...body, challenge, nonce: solvePow(challenge, bits) }, H));
}

// The device anchor only prices registrations; it must never become a way to
// tell that two cases share a browser.
test('device anchor raises pow for the same browser and is not linkable to cases', async () => {
  const dev = 'testdevice0001';
  const before = await j(await fetch(B + '/api/pow', { headers: { 'X-Device': dev } }));
  const a = await register({}, dev);
  const after = await j(await fetch(B + '/api/pow', { headers: { 'X-Device': dev } }));
  assert.ok(after.bits > before.bits, `same browser must cost more (${before.bits} -> ${after.bits})`);
  // a different browser on the same network is not charged the device surcharge
  const other = await j(await fetch(B + '/api/pow', { headers: { 'X-Device': 'testdevice0002' } }));
  assert.ok(other.bits < after.bits, 'a fresh browser must not inherit the surcharge');
  // and nothing about the anchor is readable back out of the case
  const audit = await j(await fetch(B + '/api/audit/' + a.anon_id));
  assert.ok(!JSON.stringify(audit).includes(dev), 'anchor must not appear anywhere in the case');
});

// difficulty also depends on how many cases this network made today
test('pow difficulty escalates for repeated registrations from one network', async () => {
  const first = await j(await fetch(B + '/api/pow'));
  for (let i = 0; i < 3; i++) await register();
  const later = await j(await fetch(B + '/api/pow'));
  assert.ok(later.bits > first.bits, `difficulty must rise (${first.bits} -> ${later.bits})`);
});

test('stats reflects LATEST status per case (HAVING seq=MAX(seq) idiom)', async () => {
  // case walks reception -> detention -> released; stats must count it as released only
  const { anon_id, token } = await register();
  const H = { 'X-Case-Token': token };
  for (const status of ['reception', 'detention', 'released']) {
    const r = await post('/api/checkin', { anon_id, status }, H);
    assert.strictEqual(r.status, 200);
  }
  const stats = await j(await fetch(B + '/api/stats?include=all'));
  const get = s => stats.by_status.find(x => x.status === s)?.n ?? 0;
  assert.strictEqual(get('released'), 1, 'latest status must win');
  assert.strictEqual(get('reception'), 0, 'stale statuses must not be counted');
  assert.strictEqual(get('detention'), 0);
});

test('audit chain intact after multiple events', async () => {
  const { anon_id, token } = await register();
  await post('/api/checkin', { anon_id, status: 'reception', note: 'x' }, { 'X-Case-Token': token });
  const a = await j(await fetch(`${B}/api/audit/${anon_id}`));
  assert.strictEqual(a.chain_intact, true);
});

test('consent grants read-only access, revoke closes it, access is logged', async () => {
  const { anon_id, token } = await register();
  const H = { 'X-Case-Token': token };
  const { code } = await j(await post('/api/consent', { anon_id }, H));
  assert.match(code, /^SHARE-/);
  assert.strictEqual((await fetch(`${B}/api/case/${anon_id}?share=${code}`)).status, 200);
  const { accesses } = await j(await fetch(`${B}/api/consents/${anon_id}`, { headers: H }));
  assert.strictEqual(accesses.length, 1);
  await post('/api/consent/revoke', { anon_id, code }, H);
  assert.strictEqual((await fetch(`${B}/api/case/${anon_id}?share=${code}`)).status, 403);
});

test('appointments: owner creates, consent can view, done works', async () => {
  const { anon_id, token } = await register();
  const H = { 'X-Case-Token': token };
  const due = new Date(Date.now() + 7 * 864e5).toISOString();
  assert.strictEqual((await post('/api/appointment', { anon_id, due_ts: due, title: 'BFA interview' }, H)).status, 200);
  const { code } = await j(await post('/api/consent', { anon_id }, H));
  const viaConsent = await j(await fetch(`${B}/api/appointments/${anon_id}?share=${code}`));
  assert.strictEqual(viaConsent.length, 1);
  assert.strictEqual(viaConsent[0].title, 'BFA interview');
  const mine = await j(await fetch(`${B}/api/appointments/${anon_id}`, { headers: H }));
  await post('/api/appointment/done', { anon_id, id: mine[0].id }, H);
  const after1 = await j(await fetch(`${B}/api/appointments/${anon_id}`, { headers: H }));
  assert.strictEqual(after1[0].done, 1);
  assert.strictEqual((await fetch(`${B}/api/appointments/${anon_id}`)).status, 403, 'no public access');
});

test('erase wipes private data but keeps tombstone + chain', async () => {
  const { anon_id, token } = await register();
  const H = { 'X-Case-Token': token };
  await post('/api/checkin', { anon_id, status: 'detention', lat: 48.2, lon: 16.4, note: 'secret' }, H);
  await post('/api/erase', { anon_id }, H);
  const c = await j(await fetch(`${B}/api/case/${anon_id}`, { headers: H }));
  for (const e of c.events) { assert.strictEqual(e.lat, null); assert.strictEqual(e.note, null); }
});
// An erased case must not be writable again. Before this was enforced, a check-in
// after erasure returned 200: the private half was silently dropped (the key was
// gone) while the public status and last-seen still moved, so an erased case could
// be made to look alive again -- and a phone replaying its offline queue after an
// erasure did exactly that without anyone intending it.
test('an erased case is a tombstone: writes are refused, reads still work', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  await post('/api/checkin', { anon_id: a.anon_id, status: 'detention', note: 'before' }, H);
  await post('/api/erase', { anon_id: a.anon_id }, H);

  // Every kind of write, not just the one we happened to think of.
  for (const [path, body] of [
    ['/api/checkin', { anon_id: a.anon_id, status: 'free', note: 'after erasure' }],
    ['/api/document', { anon_id: a.anon_id, name: 'x.txt', mime: 'text/plain', data: 'aGk=' }],
    ['/api/appointment', { anon_id: a.anon_id, title: 'interview', due_ts: new Date(Date.now() + 864e5).toISOString() }],
    ['/api/consent', { anon_id: a.anon_id }],
    ['/api/family/create', { anon_id: a.anon_id }],
  ]) {
    const r = await post(path, body, H);
    assert.strictEqual(r.status, 410, `${path} must be refused with 410 Gone`);
    assert.strictEqual((await r.json()).code, 'case_erased');
  }

  // 410 is a 4xx on purpose: the offline queue drops those, so a stale queue
  // drains instead of resurrecting the case.
  assert.ok(410 >= 400 && 410 < 500);

  // The status must not have moved, and no new event may have been appended.
  const after = await j(await fetch(`${B}/api/case/${a.anon_id}`, { headers: H }));
  assert.ok(!after.events.some(e => e.kind === 'checkin' && e.status === 'free'),
    'the refused check-in must not be in the chain');

  // Reads still work: the person has to be able to see their own tombstone and
  // the chain that still verifies.
  const audit = await j(await fetch(`${B}/api/audit/${a.anon_id}`));
  assert.strictEqual(audit.chain_intact, true);

  // Erasing again stays idempotent -- a person may well press it twice.
  assert.strictEqual((await post('/api/erase', { anon_id: a.anon_id }, H)).status, 200);
});

test('public table computes days_held from detention spans', async () => {
  const { anon_id, token } = await register();
  const H = { 'X-Case-Token': token };
  await post('/api/checkin', { anon_id, status: 'detention' }, H);
  const rows = await j(await fetch(B + '/api/public'));
  const me = rows.find(r => r.anon_id === anon_id);
  assert.ok(me, 'case appears in public table');
  assert.strictEqual(me.days_held, 0, 'just detained: 0 full days');
  assert.ok(Array.isArray(me.activity) && me.activity.length >= 2);
  await post('/api/checkin', { anon_id, status: 'released' }, H);
  const me2 = (await j(await fetch(B + '/api/public'))).find(r => r.anon_id === anon_id);
  assert.strictEqual(me2.status, 'released');
  assert.strictEqual(me2.days_held, 0, 'detention span closed by release');
});

test('ics calendar export: owner and consent access, valid VCALENDAR', async () => {
  const { anon_id, token } = await register();
  const H = { 'X-Case-Token': token };
  const due = new Date(Date.now() + 3 * 864e5).toISOString();
  await post('/api/appointment', { anon_id, due_ts: due, title: 'BFA interview; Vienna, 3rd floor' }, H);
  const r = await fetch(`${B}/api/appointments/${anon_id}/calendar.ics?token=${encodeURIComponent(token)}`);
  assert.strictEqual(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/calendar/);
  const ics = await r.text();
  assert.ok(ics.startsWith('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('BEGIN:VEVENT'));
  assert.ok(ics.includes('SUMMARY:BFA interview\\; Vienna\\, 3rd floor'), 'ICS escaping');
  assert.ok(ics.includes('TRIGGER:-P2D'), 'has reminder alarm');
  assert.strictEqual((await fetch(`${B}/api/appointments/${anon_id}/calendar.ics`)).status, 403, 'no public access');
  const { code } = await j(await post('/api/consent', { anon_id }, H));
  assert.strictEqual((await fetch(`${B}/api/appointments/${anon_id}/calendar.ics?share=${code}`)).status, 200, 'consent access');
});

test('stats includes detention_over_60d list', async () => {
  const s = await j(await fetch(B + '/api/stats?include=all'));
  assert.ok(Array.isArray(s.detention_over_60d));
  assert.ok(Array.isArray(s.long_waits));
});

test('rejoin: link key + 6-digit PIN issues fresh token; wrong PIN locks out', async () => {
  const reg = await register({ pin: '420420' });
  assert.strictEqual(reg.pin, '420420', 'chosen PIN accepted');
  assert.ok(reg.rejoin_key, 'rejoin key issued');
  // wrong pin
  assert.strictEqual((await post('/api/rejoin', { key: reg.rejoin_key, pin: '000000' })).status, 401);
  // right pin -> new token works, and old token also still works
  const rj = await j(await post('/api/rejoin', { key: reg.rejoin_key, pin: '420420' }));
  assert.strictEqual(rj.anon_id, reg.anon_id);
  assert.notStrictEqual(rj.token, reg.token);
  const r = await post('/api/checkin', { anon_id: rj.anon_id, status: 'reception' }, { 'X-Case-Token': rj.token });
  assert.strictEqual(r.status, 200, 'new token authenticates');
  // audit chain still intact and contains the rejoin event
  const audit = await j(await fetch(`${B}/api/audit/${reg.anon_id}`));
  assert.ok(audit.chain_intact);
  assert.ok(audit.events.some(e => e.kind === 'rejoin'));
  // brute-force lockout after 5 wrong PINs
  const reg2 = await register();
  assert.match(reg2.pin, /^\d{6}$/, 'server assigns a 6-digit PIN');
  for (let i = 0; i < 5; i++) await post('/api/rejoin', { key: reg2.rejoin_key, pin: '999999' });
  const locked = await post('/api/rejoin', { key: reg2.rejoin_key, pin: reg2.pin });
  assert.strictEqual(locked.status, 429, 'locked even with the right PIN');
});

test('pin change keeps the QR/link valid; new_link rotates it', async () => {
  const reg = await register();
  const H = { 'X-Case-Token': reg.token };
  // default: PIN only. The QR/screenshot people carry must keep working.
  const changed = await j(await post('/api/pin', { anon_id: reg.anon_id, pin: '111111' }, H));
  assert.strictEqual(changed.rejoin_key, undefined, 'link not rotated by default');
  assert.strictEqual((await post('/api/rejoin', { key: reg.rejoin_key, pin: reg.pin })).status, 401, 'old PIN dead');
  const same = await j(await post('/api/rejoin', { key: reg.rejoin_key, pin: '111111' }));
  assert.strictEqual(same.anon_id, reg.anon_id, 'same key + new PIN works');
  // explicit rotation: old key dies, new key works
  // rejoin issued a fresh session token; the old one is retired by design
  const H2 = { 'X-Case-Token': same.token };
  const renewed = await j(await post('/api/pin', { anon_id: reg.anon_id, pin: '222222', new_link: true }, H2));
  assert.match(renewed.pin, /^\d{6}$/);
  assert.strictEqual((await post('/api/rejoin', { key: reg.rejoin_key, pin: '111111' })).status, 401, 'old key dead');
  const rj = await j(await post('/api/rejoin', { key: renewed.rejoin_key, pin: '222222' }));
  assert.strictEqual(rj.anon_id, reg.anon_id);
});

test('documents are classified (bescheid etc.), chain stays intact', async () => {
  const { anon_id, token } = await register();
  const H = { 'X-Case-Token': token };
  const data = Buffer.from('fake-pdf').toString('base64');
  // explicit type wins
  const d1 = await j(await post('/api/document', { anon_id, name: 'letter.pdf', mime: 'application/pdf', data, doc_type: 'ladung' }, H));
  assert.strictEqual(d1.doc_type, 'ladung');
  // filename fallback classification
  const d2 = await j(await post('/api/document', { anon_id, name: 'Bescheid_BFA_2026.pdf', mime: 'application/pdf', data }, H));
  assert.strictEqual(d2.doc_type, 'bescheid');
  // invalid type -> classified, not stored raw
  const d3 = await j(await post('/api/document', { anon_id, name: 'foto.jpg', mime: 'image/jpeg', data, doc_type: 'passport' }, H));
  assert.strictEqual(d3.doc_type, 'sonstiges');
  const c = await j(await fetch(`${B}/api/case/${anon_id}`, { headers: H }));
  const docs = c.events.filter(e => e.kind === 'document');
  assert.deepStrictEqual(docs.map(d => d.doc_type), ['ladung', 'bescheid', 'sonstiges']);
  const audit = await j(await fetch(`${B}/api/audit/${anon_id}`));
  assert.ok(audit.chain_intact, 'doc_type participates in hash without breaking chain');
});

test('private data is sealed at rest under a per-case key', async () => {
  const { anon_id, token } = await register();
  const H = { 'X-Case-Token': token };
  const plain = 'very-private-document-contents';
  await post('/api/document', { anon_id, name: 'bescheid.pdf', mime: 'text/plain', data: Buffer.from(plain).toString('base64') }, H);
  await post('/api/checkin', { anon_id, status: 'detention', lat: 48.2, lon: 16.3, note: 'a note in my own words' }, H);
  await post('/api/appointment', { anon_id, title: 'lawyer Meier', due_ts: new Date(Date.now() + 864e5).toISOString() }, H);
  const c = await j(await fetch(`${B}/api/case/${anon_id}`, { headers: H }));
  const seq = c.events.find(e => e.kind === 'document').seq;
  const dl = await (await fetch(`${B}/api/case/${anon_id}/doc/${seq}`, { headers: H })).text();
  assert.strictEqual(dl, plain, 'roundtrip');

  const { default: Database } = await import('better-sqlite3');
  const raw = new Database(path.join(dir, 'test.db'), { readonly: true });
  const row = raw.prepare('SELECT doc_blob, priv FROM events WHERE seq=?').get(seq);
  assert.strictEqual(row.doc_blob.subarray(0, 4).toString(), 'RSE2', 'sealed format marker');
  assert.ok(!row.doc_blob.includes(Buffer.from(plain)), 'document plaintext absent from DB');
  assert.strictEqual(row.priv.subarray(0, 4).toString(), 'RSE2', 'file name is sealed too');
  assert.ok(!row.priv.includes(Buffer.from('bescheid.pdf')), 'file name plaintext absent from DB');

  // Nothing the person typed or measured may be readable in the raw file: not
  // the note, not the coordinates, not an appointment title.
  const ev = raw.prepare("SELECT priv, lat, lon, note, doc_name FROM events WHERE anon_id=? AND kind='checkin'").get(anon_id);
  assert.strictEqual(ev.note, null, 'no plaintext note column');
  assert.strictEqual(ev.lat, null, 'no plaintext coordinates');
  assert.ok(!ev.priv.includes(Buffer.from('a note in my own words')), 'note is ciphertext');
  const ap = raw.prepare('SELECT title, sealed FROM appointments WHERE anon_id=?').get(anon_id);
  assert.strictEqual(ap.sealed, 1);
  assert.ok(!ap.title.includes('Meier'), 'appointment title is ciphertext');

  // The key is not derivable from the case id: it is a random value stored
  // wrapped, which is what makes destroying it meaningful.
  const k = raw.prepare('SELECT wrapped FROM case_keys WHERE anon_id=?').get(anon_id);
  assert.strictEqual(k.wrapped.length, 60, 'wrapped DEK: iv+tag+32 bytes');
});

test('invite batches require a staff key', async () => {
  assert.strictEqual((await post('/api/invites', { count: 2 })).status, 401);
  const bootstrapKey = (await import('node:fs')).readFileSync(path.join(dir, 'staff-bootstrap.key'), 'utf8').trim();
  const ok = await post('/api/invites', { count: 2, label: 't' }, { 'X-Staff-Key': bootstrapKey });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual((await j(ok)).keys.length, 2);
  // delegation: mint a second key, use it, revoke it, then it stops working
  const minted = await j(await post('/api/staff/keys', { label: 'NGO X' }, { 'X-Staff-Key': bootstrapKey }));
  assert.ok(minted.key.startsWith('STAFF-'));
  assert.strictEqual((await post('/api/invites', { count: 1 }, { 'X-Staff-Key': minted.key })).status, 200);
  const keys = await j(await fetch(`${B}/api/staff/keys`, { headers: { 'X-Staff-Key': bootstrapKey } }));
  const mintedId = keys.find(k => k.label === 'NGO X').id;
  await post('/api/staff/keys/revoke', { id: mintedId }, { 'X-Staff-Key': bootstrapKey });
  assert.strictEqual((await post('/api/invites', { count: 1 }, { 'X-Staff-Key': minted.key })).status, 401);
});

test('offline proof: issued, verifiable, tamper detected', async () => {
  const { anon_id, token } = await register();
  const H = { 'X-Case-Token': token };
  await post('/api/checkin', { anon_id, status: 'reception' }, H);
  const p = await j(await fetch(`${B}/api/proof/${anon_id}`, { headers: H }));
  assert.strictEqual(p.payload.id, anon_id);
  assert.strictEqual(p.payload.status, 'reception');
  assert.ok(p.payload.chain_head, 'includes chain head hash');
  const v = await j(await post('/api/proof/verify', { proof: p.proof }));
  assert.strictEqual(v.valid, true);
  assert.strictEqual(v.payload.id, anon_id);
  // Tamper with the payload, not the tail of the signature: the last base64url
  // character of a signature carries spare bits, so replacing it can decode to
  // the very same 64 bytes and the "forgery" verifies (flaky test, real crypto).
  const [pre, body, sig] = p.proof.split('.');
  const forged = Buffer.from(body, 'base64url').toString().replace('"status":"reception"', '"status":"released"');
  const bad = await j(await post('/api/proof/verify', {
    proof: `${pre}.${Buffer.from(forged).toString('base64url')}.${sig}`,
  }));
  assert.strictEqual(bad.valid, false);
  // proof requires owner token (no public issuance)
  assert.strictEqual((await fetch(`${B}/api/proof/${anon_id}`)).status, 401);
});

test('registration requires a valid proof of work', async () => {
  // no PoW at all
  const none = await post('/api/register', {});
  assert.strictEqual(none.status, 400);
  assert.strictEqual((await j(none)).need_pow, true);
  // wrong nonce for a real challenge
  const { challenge } = await j(await fetch(B + '/api/pow'));
  const badNonce = (() => { for (let n = 0; ; n++) if (solvePow(challenge, 1) !== String(n) && !isSolution(challenge, n, 4)) return String(n); })();
  assert.strictEqual((await post('/api/register', { challenge, nonce: badNonce })).status, 400);
  // a challenge is single use: replaying the same solution fails
  const c2 = await j(await fetch(B + '/api/pow'));
  const nonce = solvePow(c2.challenge, c2.bits);
  assert.strictEqual((await post('/api/register', { challenge: c2.challenge, nonce })).status, 200);
  assert.strictEqual((await post('/api/register', { challenge: c2.challenge, nonce })).status, 400);
});

test('unlock: case on this device still needs the PIN', async () => {
  const { anon_id, token } = await register({ pin: '314159' });
  const H = { 'X-Case-Token': token };
  assert.strictEqual((await post('/api/unlock', { anon_id, pin: '000000' }, H)).status, 401);
  const ok = await post('/api/unlock', { anon_id, pin: '314159' }, H);
  assert.strictEqual(ok.status, 200);
  assert.strictEqual((await j(ok)).trust, 'new');
  // a token alone from another case must not unlock this one
  assert.strictEqual((await post('/api/unlock', { anon_id, pin: '314159' }, { 'X-Case-Token': 'nope' })).status, 401);
});

test('trust tiers: invite cases are verified, fresh self-made cases are new', async () => {
  const staffKey = (await import('node:fs')).readFileSync(path.join(dir, 'staff-bootstrap.key'), 'utf8').trim();
  const key = await j(await post('/api/invites', { count: 1 }, { 'X-Staff-Key': staffKey }));
  const claim = await j(await post('/api/invite/claim', { key: key.keys[0], pin: '246810' }));
  assert.strictEqual(claim.trust, 'verified');
  const self = await register();
  assert.strictEqual((await j(await fetch(`${B}/api/audit/${self.anon_id}`))).trust, 'new');
  // headline stats ignore the unconfirmed case but the integrity endpoint counts it
  const integrity = await j(await fetch(B + '/api/integrity'));
  assert.ok(integrity.tiers.verified >= 1);
  assert.ok(integrity.tiers.new >= 1);
  const stats = await j(await fetch(B + '/api/stats'));
  assert.ok(stats.data_quality.counted < stats.data_quality.total, 'new cases are excluded from figures');
});

test('family: join needs a live code, membership shows only public-level facts', async () => {
  const a = await register({ pin: '111111' });
  const b = await register({ pin: '222222' });
  const HA = { 'X-Case-Token': a.token }, HB = { 'X-Case-Token': b.token };
  await post('/api/checkin', { anon_id: b.anon_id, status: 'detention', lat: 48.1, lon: 16.3, note: 'secret note' }, HB);

  assert.strictEqual((await post('/api/family/create', { anon_id: a.anon_id }, HA)).status, 200);
  // a wrong code never joins anything
  assert.strictEqual((await post('/api/family/join', { anon_id: b.anon_id, code: 'ZZZZZZ' }, HB)).status, 400);
  const { code } = await j(await post('/api/family/code', { anon_id: a.anon_id }, HA));
  assert.strictEqual((await post('/api/family/join', { anon_id: b.anon_id, code }, HB)).status, 200);
  // single use: the same code cannot pull in a third person
  const c = await register();
  assert.strictEqual((await post('/api/family/join', { anon_id: c.anon_id, code }, { 'X-Case-Token': c.token })).status, 400);

  const view = await j(await fetch(`${B}/api/family/${a.anon_id}`, { headers: HA }));
  assert.strictEqual(view.members.length, 2);
  const other = view.members.find(m => m.anon_id === b.anon_id);
  assert.strictEqual(other.status, 'detention');
  assert.strictEqual(other.last_seen_day.length, 10, 'day precision only');
  const leaked = JSON.stringify(view);
  assert.ok(!leaked.includes('secret note'), 'notes never cross the family link');
  assert.ok(!leaked.includes('16.3'), 'GPS never crosses the family link');
});

test('family: leaving is unilateral and immediate', async () => {
  const a = await register(), b = await register();
  const HA = { 'X-Case-Token': a.token }, HB = { 'X-Case-Token': b.token };
  await post('/api/family/create', { anon_id: a.anon_id }, HA);
  const { code } = await j(await post('/api/family/code', { anon_id: a.anon_id }, HA));
  await post('/api/family/join', { anon_id: b.anon_id, code }, HB);
  assert.strictEqual((await post('/api/family/leave', { anon_id: b.anon_id }, HB)).status, 200);
  const view = await j(await fetch(`${B}/api/family/${a.anon_id}`, { headers: HA }));
  assert.strictEqual(view.members.length, 1, 'the leaver disappears at once');
  const gone = await j(await fetch(`${B}/api/family/${b.anon_id}`, { headers: HB }));
  assert.strictEqual(gone.household_id, null);
  // and cannot be dragged back in without a fresh code typed by them
  assert.strictEqual((await post('/api/family/join', { anon_id: b.anon_id, code }, HB)).status, 400);
});

test('family: dependents are guardian-bound, audited and releasable', async () => {
  const parent = await register({ pin: '333333' });
  const HP = { 'X-Case-Token': parent.token };
  const pw = await j(await fetch(B + '/api/pow'));
  const child = await j(await post('/api/family/dependent',
    { anon_id: parent.anon_id, challenge: pw.challenge, nonce: solvePow(pw.challenge, pw.bits) }, HP));
  assert.ok(child.anon_id && child.token && child.pin, 'child is a full case of its own');

  // guardian may check in for the child; the event lands in the CHILD chain
  assert.strictEqual((await post('/api/family/checkin',
    { anon_id: parent.anon_id, child: child.anon_id, status: 'reception' }, HP)).status, 200);
  const audit = await j(await fetch(`${B}/api/audit/${child.anon_id}`));
  assert.strictEqual(audit.chain_intact, true);
  const kid = await j(await fetch(`${B}/api/case/${child.anon_id}`, { headers: { 'X-Case-Token': child.token } }));
  assert.ok(kid.events.some(e => e.kind === 'checkin' && e.note === 'by guardian'), 'guardian action is marked');

  // a stranger cannot act for someone else's dependent
  const stranger = await register();
  assert.strictEqual((await post('/api/family/checkin',
    { anon_id: stranger.anon_id, child: child.anon_id, status: 'free' }, { 'X-Case-Token': stranger.token })).status, 403);

  // release: fresh secrets, guardianship gone, old guardian powerless
  const rel = await j(await post('/api/family/release', { anon_id: parent.anon_id, child: child.anon_id }, HP));
  assert.notStrictEqual(rel.token, child.token);
  assert.strictEqual((await post('/api/family/checkin',
    { anon_id: parent.anon_id, child: child.anon_id, status: 'free' }, HP)).status, 403);
});

test('family: a household counts as one creator in the burst scan', async () => {
  // Six members of one family from the same network on the same day must not be
  // flagged, while six unrelated fresh cases from the same burst are.
  const head = await register();
  const HH = { 'X-Case-Token': head.token };
  await post('/api/family/create', { anon_id: head.anon_id }, HH);
  const fam = [head.anon_id];
  for (let i = 0; i < 5; i++) {
    const m = await register();
    const { code } = await j(await post('/api/family/code', { anon_id: head.anon_id }, HH));
    assert.strictEqual((await post('/api/family/join', { anon_id: m.anon_id, code }, { 'X-Case-Token': m.token })).status, 200);
    fam.push(m.anon_id);
  }
  const rows = await j(await fetch(B + '/api/public?include=flagged'));
  const byId = new Map(rows.map(r => [r.anon_id, r]));
  for (const id of fam) assert.notStrictEqual(byId.get(id)?.trust, 'flagged', `${id} must not be flagged`);
});

// --- Facilities from GPS + community proposals ------------------------------
// Traiskirchen reception centre, seeded in db.js
const TRAIS = { lat: 48.0117, lon: 16.2925 };

test('centers: GPS position resolves to the facility you are standing in', async () => {
  const near = await j(await fetch(`${B}/api/centers/near?lat=${TRAIS.lat}&lon=${TRAIS.lon}`));
  assert.ok(near.match, 'a facility matches');
  assert.match(near.match.name, /Traiskirchen/);
  assert.ok(near.match.distance_m < 200, 'distance is reported and small');

  // 200 km away nothing matches, but the nearest are still offered
  const far = await j(await fetch(`${B}/api/centers/near?lat=50.5&lon=14.0`));
  assert.strictEqual(far.match, null, 'no false positive far away');
  assert.ok(far.nearest.length > 0, 'nearest list is still returned');
  assert.ok(far.nearest[0].distance_m > far.match_radius_m);

  // the list endpoint sorts by distance when given a position
  const list = await j(await fetch(`${B}/api/centers?lat=${TRAIS.lat}&lon=${TRAIS.lon}`));
  assert.match(list[0].name, /Traiskirchen/);
  assert.strictEqual(list[0].near, true);
  assert.ok(list.some(c => c.near === false), 'far facilities are not marked near');
});

test('centers: a missing facility can be proposed and confirmed by others there', async () => {
  const a = await register();
  const HA = { 'X-Case-Token': a.token };
  const spot = { lat: 47.1234, lon: 15.4321 }; // nothing seeded here

  // no token, no proposal
  assert.strictEqual((await post('/api/centers/propose', { name: 'Container X', ...spot })).status, 401);
  // no GPS, no proposal: the position is what makes the entry checkable
  assert.strictEqual((await post('/api/centers/propose',
    { anon_id: a.anon_id, name: 'Container X' }, HA)).status, 400);

  const c = await j(await post('/api/centers/propose',
    { anon_id: a.anon_id, name: 'Containerdorf Testfeld', type: 'federal_care', ...spot }, HA));
  assert.strictEqual(c.status, 'proposed', 'starts unconfirmed');
  assert.strictEqual(c.confirmations, 1, 'the proposer counts as the first confirmation');

  // it is immediately usable for a check-in and shows up in GPS lookups there
  assert.strictEqual((await post('/api/checkin',
    { anon_id: a.anon_id, status: 'reception', center_id: c.id, ...spot }, HA)).status, 200);
  const near = await j(await fetch(`${B}/api/centers/near?lat=${spot.lat}&lon=${spot.lon}`));
  assert.strictEqual(near.match.id, c.id);

  // the proposal is in the proposer's own chain and the chain stays verifiable;
  // the public audit view shows the event kind but no note and no coordinates
  const chain = await j(await fetch(`${B}/api/audit/${a.anon_id}`));
  assert.ok(chain.chain_intact, 'chain still verifies after a proposal');
  const pub = chain.events.find(e => e.kind === 'center_proposed');
  assert.ok(pub, 'the proposal is visible as an event');
  assert.strictEqual(pub.note, undefined, 'the public audit view carries no note');
  const own = await j(await fetch(`${B}/api/case/${a.anon_id}`, { headers: HA }));
  const ev = own.events.find(e => e.kind === 'center_proposed');
  assert.ok(ev.note.includes('Containerdorf Testfeld'));
  assert.strictEqual(ev.lat, null, 'the proposal event stores no coordinates');

  // somebody who is not there cannot confirm it
  const far = await register();
  assert.strictEqual((await post(`/api/centers/${c.id}/confirm`,
    { anon_id: far.anon_id, lat: 48.2, lon: 16.37 }, { 'X-Case-Token': far.token })).status, 400);

  // two more people who ARE there promote it (RS_CENTER_CONFIRMS default 3)
  const b2 = await register(), b3 = await register();
  const r2 = await j(await post(`/api/centers/${c.id}/confirm`,
    { anon_id: b2.anon_id, ...spot }, { 'X-Case-Token': b2.token }));
  assert.strictEqual(r2.status, 'proposed', 'two is not enough');
  // confirming twice from the same case does not count twice
  await post(`/api/centers/${c.id}/confirm`, { anon_id: b2.anon_id, ...spot }, { 'X-Case-Token': b2.token });
  assert.strictEqual((await j(await post(`/api/centers/${c.id}/confirm`,
    { anon_id: b2.anon_id, ...spot }, { 'X-Case-Token': b2.token }))).confirmations, 2);

  const r3 = await j(await post(`/api/centers/${c.id}/confirm`,
    { anon_id: b3.anon_id, ...spot }, { 'X-Case-Token': b3.token }));
  assert.strictEqual(r3.status, 'confirmed', 'three independent people at the spot promote it');
});

test('centers: staff can approve or reject a proposal outright', async () => {
  const a = await register();
  const spot = { lat: 46.5, lon: 13.5 };
  const c = await j(await post('/api/centers/propose',
    { anon_id: a.anon_id, name: 'Notquartier Seehof', type: 'private', ...spot },
    { 'X-Case-Token': a.token }));
  assert.strictEqual(c.status, 'proposed');
  assert.strictEqual((await post(`/api/centers/${c.id}/review`, { approve: true })).status, 401);
  const staffKey = (await import('node:fs')).readFileSync(path.join(dir, 'staff-bootstrap.key'), 'utf8').trim();
  const ok = await j(await post(`/api/centers/${c.id}/review`, { approve: true }, { 'X-Staff-Key': staffKey }));
  assert.strictEqual(ok.status, 'confirmed');

  // A rejected facility must leave the list. It stayed in it, marked
  // "unconfirmed", which meant staff could reject a fake camp and it would still
  // be offered by every phone's picker for ever.
  const no = await j(await post(`/api/centers/${c.id}/review`, { approve: false }, { 'X-Staff-Key': staffKey }));
  assert.strictEqual(no.status, 'rejected');
  const list = await j(await fetch(`${B}/api/centers`));
  assert.ok(!list.some(r => r.id === c.id), 'a rejected facility is not served to clients');
});

// The About page promises advisers see "the full case history including GPS,
// appointments and documents", that the export can be recomputed by the other
// side, and that every access is visible to the person. All four in one test,
// because they are one promise from the outside.
test('consent: a share code opens history, documents, appointments and export', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  await post('/api/checkin', { anon_id: a.anon_id, status: 'detention', lat: 48.2, lon: 16.3, note: 'moved at night' }, H);
  await post('/api/document', { anon_id: a.anon_id, name: 'bescheid.txt', mime: 'text/plain', data: Buffer.from('hello').toString('base64') }, H);
  await post('/api/appointment', { anon_id: a.anon_id, title: 'BFA', due_ts: new Date(Date.now() + 864e5).toISOString() }, H);
  const c = await j(await post('/api/consent', { anon_id: a.anon_id }, H));
  const q = `share=${c.code}`;

  const hist = await j(await fetch(`${B}/api/case/${a.anon_id}?${q}`));
  assert.strictEqual(hist.access, 'consent');
  const checkin = hist.events.find(e => e.kind === 'checkin');
  assert.ok(checkin, 'consent includes the check-in history');
  // No GPS to include: check-ins do not send coordinates any more (the facility
  // is resolved on the device), so there is nothing here for a code to unlock.
  assert.strictEqual(checkin.lat ?? null, null, 'and there are no coordinates to reveal');
  const doc = hist.events.find(e => e.kind === 'document');
  const dl = await fetch(`${B}/api/case/${a.anon_id}/doc/${doc.seq}?${q}`);
  assert.strictEqual(await dl.text(), 'hello', 'document downloadable with the code');
  const appts = await j(await fetch(`${B}/api/appointments/${a.anon_id}?${q}`));
  assert.strictEqual(appts.length, 1);
  const ics = await fetch(`${B}/api/appointments/${a.anon_id}/calendar.ics?${q}`);
  assert.ok((await ics.text()).startsWith('BEGIN:VCALENDAR'));

  // "an opposing party can recompute it": follow the export's own recipe.
  const ex = await j(await fetch(`${B}/api/export/${a.anon_id}?${q}`));
  let prev = 'GENESIS';
  for (const e of ex.events) {
    const payload = e.payload_v === 2
      ? JSON.stringify({
        anon_id: ex.anon_id, ts: e.ts, kind: e.kind, status: e.status ?? null,
        center_id: e.center_id ?? null, priv_commit: e.priv_commit,
      })
      : JSON.stringify({
        anon_id: ex.anon_id, ts: e.ts, kind: e.kind, status: e.status ?? null,
        center_id: e.center_id ?? null, lat: e.lat ?? null, lon: e.lon ?? null,
        note: e.note ?? null, doc_name: e.doc_name ?? null,
        ...(e.doc_type ? { doc_type: e.doc_type } : {}),
      });
    assert.strictEqual(e.prev_hash, prev, 'chain links');
    assert.strictEqual(crypto.createHash('sha256').update(prev + payload).digest('hex'), e.hash,
      'export can be recomputed from its own chain_note recipe');
    // and the commitment must open to the private data the export shows, by the
    // recipe in commit_note: otherwise "the record cannot be changed in secret"
    // would only cover the timestamps.
    if (e.payload_v === 2 && e.private) {
      const pj = JSON.stringify({
        lat: e.private.lat ?? null, lon: e.private.lon ?? null, note: e.private.note ?? null,
        doc_name: e.private.doc_name ?? null, doc_mime: e.private.doc_mime ?? null,
        doc_type: e.private.doc_type ?? null,
      });
      assert.strictEqual(crypto.createHash('sha256').update(e.priv_salt + pj).digest('hex'), e.priv_commit,
        'commitment opens to the private data shown');
    }
    prev = e.hash;
  }

  // every access shows up for the owner, and revocation is immediate
  const seen = await j(await fetch(`${B}/api/consents/${a.anon_id}`, { headers: H }));
  assert.deepStrictEqual([...new Set(seen.accesses.map(x => x.action))].sort(),
    ['appointments', 'calendar', 'case', 'document', 'export']);
  await post('/api/consent/revoke', { anon_id: a.anon_id, code: c.code }, H);
  assert.strictEqual((await fetch(`${B}/api/case/${a.anon_id}?${q}`)).status, 403);
  assert.strictEqual((await fetch(`${B}/api/case/${a.anon_id}/doc/${doc.seq}?${q}`)).status, 403);
});

// "one tap irreversibly removes GPS, notes, documents and appointments".
test('erasure clears every private field the UI promises', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  await post('/api/checkin', { anon_id: a.anon_id, status: 'detention', lat: 48.2, lon: 16.3, note: 'private' }, H);
  await post('/api/document', { anon_id: a.anon_id, name: 'x.txt', mime: 'text/plain', data: Buffer.from('s').toString('base64') }, H);
  await post('/api/appointment', { anon_id: a.anon_id, title: 'lawyer Meier', due_ts: new Date(Date.now() + 864e5).toISOString() }, H);
  const c = await j(await post('/api/consent', { anon_id: a.anon_id }, H));
  await post('/api/erase', { anon_id: a.anon_id }, H);

  const after = await j(await fetch(`${B}/api/case/${a.anon_id}`, { headers: H }));
  for (const e of after.events) {
    assert.strictEqual(e.lat, null); assert.strictEqual(e.lon, null);
    assert.strictEqual(e.note, null); assert.strictEqual(e.doc_name, null);
  }
  assert.deepStrictEqual(await j(await fetch(`${B}/api/appointments/${a.anon_id}`, { headers: H })), [],
    'appointment titles are free text and go with the rest');
  assert.strictEqual((await fetch(`${B}/api/case/${a.anon_id}?share=${c.code}`)).status, 403,
    'erasure revokes outstanding share codes');
  assert.ok((await j(await fetch(`${B}/api/audit/${a.anon_id}`))).events.length, 'the chain itself stays');
});

// The claim on the privacy page is not "we blank the columns" but "we destroy
// the key, so it is gone from backups too". That is a testable claim, and this
// is the test: take a copy of the sealed bytes BEFORE the erasure (which is what
// a backup is), erase, and then show that the operator holding both the old copy
// and the current key material still cannot read the data.
test('erasure is crypto-shredding: a pre-erasure backup stays unreadable', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  const secret = 'the-note-nobody-may-recover';
  await post('/api/checkin', { anon_id: a.anon_id, status: 'detention', lat: 48.21, lon: 16.37, note: secret }, H);
  await post('/api/document', { anon_id: a.anon_id, name: 'bescheid.pdf', mime: 'text/plain', data: Buffer.from('doc-body').toString('base64') }, H);

  const { default: Database } = await import('better-sqlite3');
  const live = new Database(path.join(dir, 'test.db'), { readonly: true });
  // a backup: the ciphertext exactly as it is right now
  const backup = live.prepare("SELECT priv, doc_blob FROM events WHERE anon_id=? AND kind='document'").get(a.anon_id);
  const backupNote = live.prepare("SELECT priv FROM events WHERE anon_id=? AND kind='checkin'").get(a.anon_id);
  assert.ok(backup.doc_blob && backupNote.priv, 'there is something to lose');

  const receipt = await j(await post('/api/erase', { anon_id: a.anon_id }, H));
  assert.strictEqual(receipt.key_destroyed, 1);
  assert.ok(receipt.docs_destroyed >= 1);

  // 1. the key is gone from the live DB, so nothing can unwrap the backup blobs
  assert.strictEqual(live.prepare('SELECT 1 FROM case_keys WHERE anon_id=?').get(a.anon_id), undefined,
    'the per-case key row is deleted, not just the plaintext');
  // 2. and the backup ciphertext never contained the plaintext to begin with
  assert.ok(!backupNote.priv.includes(Buffer.from(secret)), 'backup holds ciphertext only');
  // 3. the master key still exists (we did not throw away everyone else's data)
  //    and is still useless here: the DEK was random, not derived from the id.
  const { unwrapDek } = await import('./keys.js');
  assert.strictEqual(unwrapDek(a.anon_id, backup.doc_blob.subarray(0, 60)), null,
    'no key derivable from the case id can open the sealed data');
  // 4. other cases are unaffected — shredding is per person, not per server
  const b = await register();
  const HB = { 'X-Case-Token': b.token };
  await post('/api/checkin', { anon_id: b.anon_id, status: 'free', lat: 47.1, lon: 15.4, note: 'still here' }, HB);
  const other = await j(await fetch(`${B}/api/case/${b.anon_id}`, { headers: HB }));
  assert.strictEqual(other.events.find(e => e.kind === 'checkin').note, 'still here');

  // 5. the receipt is checkable by the person and by a supervisory authority
  const r = await j(await fetch(`${B}/api/erasure/${a.anon_id}`));
  assert.strictEqual(r.complete, true, 'nothing private left behind');
  assert.strictEqual(r.key_destroyed, true);
  assert.strictEqual(r.private_rows_remaining, 0);
  assert.strictEqual(r.appointments_remaining, 0);
  assert.strictEqual(r.legal_basis, 'Art. 17 GDPR');
  // the document endpoint says "erased", permanently, instead of erroring
  const c2 = await j(await fetch(`${B}/api/case/${a.anon_id}`, { headers: H }));
  const docEv = c2.events.find(e => e.kind === 'document');
  assert.strictEqual(docEv.redacted, true, 'the timeline admits the gap');
  assert.strictEqual((await fetch(`${B}/api/case/${a.anon_id}/doc/${docEv.seq}`, { headers: H })).status, 410);
});

// Erasure must not cost the person their evidence: the chain of an erased case
// still has to verify, end to end, by the published recipe. This is the whole
// reason the payload commits to a salted hash instead of to the values.
test('an erased case still verifies as a chain', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  await post('/api/checkin', { anon_id: a.anon_id, status: 'reception', lat: 48.0, lon: 16.2, note: 'arrived' }, H);
  await post('/api/checkin', { anon_id: a.anon_id, status: 'detention', lat: 47.4, lon: 14.9, note: 'transferred' }, H);
  await post('/api/erase', { anon_id: a.anon_id }, H);

  const audit = await j(await fetch(`${B}/api/audit/${a.anon_id}`));
  assert.strictEqual(audit.chain_intact, true, 'links still line up after erasure');

  // and recompute every hash from the export, as an outsider would
  const ex = await j(await fetch(`${B}/api/export/${a.anon_id}`, { headers: H }));
  let prev = 'GENESIS';
  for (const e of ex.events) {
    assert.strictEqual(e.prev_hash, prev);
    const payload = JSON.stringify({
      anon_id: ex.anon_id, ts: e.ts, kind: e.kind, status: e.status ?? null,
      center_id: e.center_id ?? null, priv_commit: e.priv_commit,
    });
    assert.strictEqual(crypto.createHash('sha256').update(prev + payload).digest('hex'), e.hash,
      'an erased event still recomputes: the payload never held the private values');
    prev = e.hash;
  }
  assert.ok(ex.events.some(e => e.redacted), 'and it is visible that data was removed');
});

// A commitment that anyone could open by guessing would leak the very thing it
// protects: "was this person at Traiskirchen on the 3rd?" is a short list of
// candidate values. The salt is what makes the commitment safe to publish.
test('the event commitment does not leak the private values', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  await post('/api/checkin', { anon_id: a.anon_id, status: 'reception', note: 'held since tuesday' }, H);
  const ex = await j(await fetch(`${B}/api/export/${a.anon_id}`, { headers: H }));
  const ev = ex.events.find(e => e.kind === 'checkin');
  // The commitment is opened with the values actually kept. Coordinates are no
  // longer among them, so the guessable space is the note alone.
  const guess = JSON.stringify({
    lat: null, lon: null, note: 'held since tuesday',
    doc_name: null, doc_mime: null, doc_type: null,
  });
  // Knowing the exact values is not enough without the salt.
  assert.notStrictEqual(crypto.createHash('sha256').update(guess).digest('hex'), ev.priv_commit,
    'the commitment is salted, so a guessed position does not confirm itself');
  assert.strictEqual(crypto.createHash('sha256').update(ev.priv_salt + guess).digest('hex'), ev.priv_commit,
    'with the salt (which only the owner and their counterparty get) it opens');
  assert.ok(ev.priv_salt.length >= 64, 'salt is 32 bytes of randomness');
});

// Every error the API can return has to reach the person in their own
// language, not as English developer text. The contract is: `error` (English,
// for auditors and logs) plus a stable `code`, and the client renders
// `t['e_' + code]`. A new error without a translation is a bug, so it fails here
// rather than surfacing as "unknown or used code" on someone's phone.
test('every server error carries a code that every language translates', async () => {
  const src = ['index.js', 'family.js', 'sybil.js']
    .map(f => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  const bare = src.match(/error: '[^']+'(?!, code)/g) || [];
  assert.deepStrictEqual(bare, [], 'these errors have no machine code');
  const codes = [...new Set([...src.matchAll(/code: '([a-z0-9_]+)'/g)].map(m => m[1]))];
  assert.ok(codes.length > 30, 'found the codes at all');

  const dir = new URL('../web/src/locales/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const t = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    const missing = codes.filter(c => !t['e_' + c]);
    assert.deepStrictEqual(missing, [], `${f} is missing error strings`);
  }

  // and the wire format actually looks like that
  const r = await j(await post('/api/unlock', { anon_id: 'RS-NOPE-NOPE', pin: '123456' }));
  assert.ok(r.code && r.error, 'errors carry both a code and English text');
});

// The app writes no access log, but nothing in front of it is under our control:
// proxies, CDNs and crash reporters log request lines by default. So the private
// endpoints must be reachable without putting the case ID in the URL, or "which
// case was read, when" leaks through infrastructure we do not own and cannot
// erase on request.
test('private endpoints work with no ID in the URL', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  await post('/api/checkin', { anon_id: a.anon_id, status: 'reception', note: 'hello' }, H);

  const mine = await j(await fetch(`${B}/api/me/case`, { headers: H }));
  assert.strictEqual(mine.anon_id, a.anon_id, 'the token alone identifies the case');
  assert.ok(mine.events.some(e => e.kind === 'checkin'), 'and returns the same data');

  // Same for the rest of the private surface.
  for (const path of ['/api/me/export', '/api/me/appointments', '/api/me/consents',
    '/api/me/family', '/api/me/proof', '/api/me/audit']) {
    const r = await fetch(`${B}${path}`, { headers: H });
    assert.strictEqual(r.status, 200, `${path} is reachable without an ID`);
  }

  // It must be the token doing the work, not the shape of the URL.
  assert.strictEqual((await fetch(`${B}/api/me/case`)).status, 404,
    'no token: the route does not even admit to existing');
  assert.strictEqual((await fetch(`${B}/api/me/case`, {
    headers: { 'X-Case-Token': 'not-a-real-token' } })).status, 404, 'wrong token: same');

  // And one case's token must never resolve to another's data.
  const b = await register();
  const other = await j(await fetch(`${B}/api/me/case`, { headers: { 'X-Case-Token': b.token } }));
  assert.strictEqual(other.anon_id, b.anon_id, 'each token resolves to its own case only');
  assert.notStrictEqual(other.anon_id, a.anon_id);
});

// Data minimisation is a promise the code has to keep against its own future,
// and against its own past: old bundles and check-ins queued offline by a
// previous version still send coordinates. A promise not to store them has to be
// kept by the server, or it is only a promise about the client we shipped today.
test('a check-in stores no coordinates, whatever the client sends', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  await post('/api/checkin', {
    anon_id: a.anon_id, status: 'reception',
    lat: 48.01173456789, lon: 16.29254321,   // as an older client would send
    note: 'arrived at night',
  }, H);

  // Not in the owner's own export -- the most privileged view there is.
  const ex = await j(await fetch(`${B}/api/export/${a.anon_id}`, { headers: H }));
  const ev = ex.events.find(e => e.kind === 'checkin');
  assert.strictEqual(ev.private.lat, null, 'no latitude anywhere');
  assert.strictEqual(ev.private.lon, null, 'no longitude anywhere');
  assert.strictEqual(ev.private.note, 'arrived at night', 'but the note the person wrote is kept');

  // And not in the database file, in any column or any sealed blob.
  const { default: Database } = await import('better-sqlite3');
  const raw = new Database(path.join(dir, 'test.db'), { readonly: true });
  const row = raw.prepare("SELECT lat, lon, priv, cell_hash FROM events WHERE anon_id=? AND kind='checkin'").get(a.anon_id);
  raw.close();
  assert.strictEqual(row.lat, null, 'no plaintext latitude column');
  assert.strictEqual(row.lon, null, 'no plaintext longitude column');
  assert.strictEqual(row.cell_hash, null, 'and no location cell hash: that signal is retired');
  // 48.0117 would appear in the sealed JSON if it had been kept.
  assert.ok(!row.priv.includes(Buffer.from('48.01')), 'not even inside the ciphertext');
});

// The facility list is public data, so the client can hold it and match on the
// device. This test pins the property that makes that worthwhile: the list
// endpoint needs no position at all.
test('the facility list is servable without any coordinates', async () => {
  const all = await j(await fetch(`${B}/api/centers`));
  assert.ok(Array.isArray(all) && all.length > 0, 'the whole list comes back');
  assert.ok(all.every(c => 'lat' in c && 'name' in c),
    'with the coordinates the device needs to do its own matching');
  // Small enough that downloading the haystack beats sending the needle.
  assert.ok(JSON.stringify(all).length < 200_000, 'and it is small enough to ship to a phone');
});

// English is the source of truth and everything falls back to it, but a
// silently English button in an Arabic UI is exactly the kind of small failure
// nobody reports. Keep the files complete, and keep them from drifting into
// untranslated copies of the English string.
test('every language file is complete and actually translated', async () => {
  const dir = new URL('../web/src/locales/', import.meta.url);
  const load = f => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  const en = load('en.json');
  const keys = Object.keys(en);
  // proper nouns and symbols that are the same everywhere
  const shared = new Set(['title', 'none', 'pin']);
  for (const f of readdirSync(dir).filter(x => x !== 'en.json')) {
    const t = load(f);
    assert.deepStrictEqual(keys.filter(k => !(k in t)), [], `${f} is missing keys`);
    const copied = keys.filter(k => !shared.has(k) && t[k] === en[k]);
    assert.ok(copied.length < 12, `${f} still has English text: ${copied.join(', ')}`);
  }
});

// The privacy notice promises "no referrer, to anyone" and a strict policy on
// what a browser may load. Those promises are headers, and a header is the
// easiest thing in a codebase to lose in a refactor without anybody noticing.
test('every response carries the privacy headers the notice promises', async () => {
  for (const path of ['/api/public', '/api/stats', '/api/audit/RS-XXXX-XXXX']) {
    const r = await fetch(B + path);
    assert.strictEqual(r.headers.get('referrer-policy'), 'no-referrer', `${path}: no referrer`);
    assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff', `${path}: no sniffing`);
    assert.match(r.headers.get('content-security-policy') || '', /default-src 'none'/, `${path}: inert`);
    assert.match(r.headers.get('content-security-policy') || '', /sandbox/, `${path}: sandboxed`);
    // A version banner tells a scanner which CVE to try and tells a user nothing.
    assert.strictEqual(r.headers.get('x-powered-by'), null, `${path}: no server banner`);
  }
});

test('private responses are never cacheable, public reads are', async () => {
  const a = await register();
  const priv = await fetch(`${B}/api/me/case`, { headers: { 'X-Case-Token': a.token } });
  assert.strictEqual(priv.headers.get('cache-control'), 'no-store',
    'a case must not sit in an intermediary cache');
  const pub = await fetch(`${B}/api/public`);
  assert.match(pub.headers.get('cache-control') || '', /public/,
    'the anonymous table is meant to be cached');
  // The distinction has to be structural, not a per-route habit: a new private
  // endpoint must be no-store because it was not named, not because someone
  // remembered.
  const appts = await fetch(`${B}/api/me/appointments`, { headers: { 'X-Case-Token': a.token } });
  assert.strictEqual(appts.headers.get('cache-control'), 'no-store');
});

// A file name and a MIME type come from a phone's file picker, i.e. from the
// network. Echoing them back unchanged is how "someone uploaded a photo" turns
// into "someone ran HTML on our origin", in the browser of an NGO holding a
// share code.
test('a document is served inert, whatever it claims to be', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  await post('/api/document', {
    anon_id: a.anon_id,
    name: 'evil"; drop\r\nX-Injected: yes\r\n\u00e4öü.html',
    mime: 'text/html',
    data: Buffer.from('<script>alert(1)</script>').toString('base64'),
  }, H);
  const hist = await j(await fetch(`${B}/api/me/case`, { headers: H }));
  const doc = hist.events.find(e => e.kind === 'document');
  const r = await fetch(`${B}/api/case/${a.anon_id}/doc/${doc.seq}`, { headers: H });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.headers.get('content-type'), 'application/octet-stream',
    'an unexpected type is served as an opaque download, never as text/html');
  const cd = r.headers.get('content-disposition');
  assert.match(cd, /^attachment;/, 'always an attachment');
  assert.ok(!/\r|\n/.test(cd), 'no header injection through the file name');
  // The name is still *in* the header, percent-encoded inside filename* -- that
  // is fine and correct. What must not exist is a header of its own.
  assert.strictEqual(r.headers.get('x-injected'), null, 'the injected header did not appear');
  assert.match(cd, /filename\*=UTF-8''/, 'the real name survives, percent-encoded');
  assert.match(r.headers.get('content-security-policy') || '', /sandbox/);
  // A real photo keeps its type, so a phone can preview it.
  await post('/api/document', {
    anon_id: a.anon_id, name: 'bescheid.jpg', mime: 'image/jpeg; charset=binary',
    data: Buffer.from('jpegbytes').toString('base64'),
  }, H);
  const h2 = await j(await fetch(`${B}/api/me/case`, { headers: H }));
  const jpg = h2.events.filter(e => e.kind === 'document').pop();
  const r2 = await fetch(`${B}/api/case/${a.anon_id}/doc/${jpg.seq}`, { headers: H });
  assert.strictEqual(r2.headers.get('content-type'), 'image/jpeg');
});

// The Art. 9 gate is the one bit of UI with a legal obligation behind it: it has
// to be readable in the language the person actually reads, or it is not
// informed consent. (Whether it is *shown* is App.tsx's job; that it exists to
// show is this file's.)
test('the Art. 9 consent notice exists in every language', async () => {
  const dir = new URL('../web/src/locales/', import.meta.url);
  const load = f => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  const en = load('en.json');
  const keys = Object.keys(en).filter(k => k.startsWith('doc9'));
  assert.ok(keys.length >= 16, 'the notice is more than a title and a button');
  for (const f of readdirSync(dir)) {
    const t = load(f);
    for (const k of keys) {
      assert.ok(typeof t[k] === 'string' && t[k].trim(), `${f}: ${k} is missing`);
      if (f !== 'en.json') assert.notStrictEqual(t[k], en[k], `${f}: ${k} is still English`);
    }
    // The three facts a person needs to decide, plus the limit, plus a way out.
    assert.ok(t.doc9Withdraw && t.doc9Review, `${f}: consent must be withdrawable`);
  }
});

// Test records must be marked, and marking must be the server's decision. The
// alpha's public table is mostly seeded fiction; a reader has no way to tell
// unless we say so, and a client must not be able to say so about itself.
test('test records are marked by the instance, not by the client', async () => {
  // this server runs without RS_DEMO, so nothing it creates is a test record --
  // and asking for one changes nothing.
  const a = await register({ demo: 1 });
  const rows = await j(await fetch(B + '/api/public'));
  const mine = rows.find(r => r.anon_id === a.anon_id);
  assert.ok(mine, 'the case is in the public table');
  assert.ok(!mine.demo, 'a client cannot mark (or unmark) its own case');
  const one = await j(await fetch(B + '/api/public/' + a.anon_id));
  assert.strictEqual(one.demo, 0, 'the per-case read states the flag either way');
});

test('the test-record badge exists in every language', async () => {
  const dir = new URL('../web/src/locales/', import.meta.url);
  const load = f => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  const en = load('en.json');
  for (const f of readdirSync(dir)) {
    const t = load(f);
    for (const k of ['demoTag', 'demoHint', 'alphaNote']) {
      assert.ok(typeof t[k] === 'string' && t[k].trim(), `${f}: ${k} is missing`);
      // demoTag is exempt: "test" is the word in French, Kurmanji and Turkish
      // too, and forcing a difference would mean inventing a worse one.
      if (f !== 'en.json' && k !== 'demoTag') assert.notStrictEqual(t[k], en[k], `${f}: ${k} is still English`);
    }
    // The banner is where someone who never hovers a chip finds out.
    assert.ok(t.alphaNote.length > 60, `${f}: alphaNote must mention the test entries`);
  }
});

// The privacy notice (3.3) and the About page both promise that a person sees
// every read of their private data by anyone else, with the key that was used.
// These tests are what keeps that promise from quietly becoming decorative.
test('access ledger: a share-code read lands in the owner\'s chain, naming the key', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  await post('/api/checkin', { anon_id: a.anon_id, status: 'reception', note: 'private' }, H);
  const c = await j(await post('/api/consent', { anon_id: a.anon_id }, H));
  assert.ok(/^K-/.test(c.key_ref), 'a consent gets a key reference');
  assert.notStrictEqual(c.key_ref, c.code, 'the reference is not the credential');

  const before = await j(await fetch(`${B}/api/me/case`, { headers: H }));
  assert.strictEqual(before.events.filter(e => e.kind === 'access').length, 0,
    'the owner reading their own case records nothing');

  await fetch(`${B}/api/case/${a.anon_id}?share=${c.code}`);
  const after = await j(await fetch(`${B}/api/me/case`, { headers: H }));
  const acc = after.events.filter(e => e.kind === 'access');
  assert.strictEqual(acc.length, 1, 'the helper read is recorded');
  assert.deepStrictEqual(acc[0].access, { via: 'consent', key_ref: c.key_ref, action: 'case' });
  assert.ok(!JSON.stringify(after.events).includes(c.code), 'the share code itself is never in the chain');

  // A lawyer working through a case is one entry, not one per click...
  await fetch(`${B}/api/case/${a.anon_id}?share=${c.code}`);
  const again = await j(await fetch(`${B}/api/me/case`, { headers: H }));
  assert.strictEqual(again.events.filter(e => e.kind === 'access').length, 1, 'repeats coalesce');
  // ...but a different kind of read is a different fact.
  await fetch(`${B}/api/export/${a.anon_id}?share=${c.code}`);
  const ex = await j(await fetch(`${B}/api/me/case`, { headers: H }));
  const kinds = ex.events.filter(e => e.kind === 'access').map(e => e.access.action).sort();
  assert.deepStrictEqual(kinds, ['case', 'export']);

  // Being read must never make somebody look active or present.
  const pub = (await j(await fetch(`${B}/api/public`))).find(r => r.anon_id === a.anon_id);
  const own = ex.events.filter(e => e.kind !== 'access');
  assert.strictEqual(pub.last_seen, own[own.length - 1].ts,
    'last_seen is the last thing the person did, not the last time somebody looked');
  const pubCase = await j(await fetch(`${B}/api/public/${a.anon_id}`));
  assert.strictEqual(pubCase.events.filter(e => e.kind === 'access').length, 0,
    'and is not in the public timeline');

  // The row stays in the public chain (it has to, or the chain would not verify)
  // but its kind is masked: "this person has a lawyer" is itself a disclosure.
  const audit = await j(await fetch(`${B}/api/audit/${a.anon_id}`));
  assert.ok(audit.chain_intact, 'chain still verifies for anyone');
  assert.ok(audit.events.some(e => e.kind === null), 'public sees a row with no kind');
  const mine = await j(await fetch(`${B}/api/audit/${a.anon_id}`, { headers: H }));
  assert.ok(mine.events.some(e => e.kind === 'access'), 'the owner sees what it was');
});

test('access ledger: entries survive erasure, so a read cannot be laundered', async () => {
  const a = await register();
  const H = { 'X-Case-Token': a.token };
  await post('/api/checkin', { anon_id: a.anon_id, status: 'reception', note: 'secret note' }, H);
  const c = await j(await post('/api/consent', { anon_id: a.anon_id }, H));
  await fetch(`${B}/api/case/${a.anon_id}?share=${c.code}`);
  await post('/api/erase', { anon_id: a.anon_id }, H);

  const after = await j(await fetch(`${B}/api/me/case`, { headers: H }));
  const acc = after.events.filter(e => e.kind === 'access');
  assert.strictEqual(acc.length, 1, 'the access entry is still there after erasure');
  assert.strictEqual(acc[0].redacted ?? false, false, 'and still readable');
  assert.strictEqual(acc[0].access.key_ref, c.key_ref, 'including which key was used');
  const ci = after.events.find(e => e.kind === 'checkin');
  assert.ok(ci.redacted, 'while the person\'s own content is gone');
  assert.ok((await j(await fetch(`${B}/api/audit/${a.anon_id}`))).chain_intact);
});

// must run last: exhausts the per-IP registration limit (RS_REG_LIMIT=100)
test('register is rate-limited per IP', async () => {
  let got429 = false;
  for (let i = 0; i < 130; i++) {
    if ((await post('/api/register', {})).status === 429) { got429 = true; break; }
  }
  assert.ok(got429, 'eventually returns 429');
});
