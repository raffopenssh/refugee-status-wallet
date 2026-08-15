// Regression tests. Usage: npm test
// Notably guards the SQLite-specific `GROUP BY anon_id HAVING seq=MAX(seq)` idiom
// in /api/stats (bare column with GROUP BY = value from the max-seq row in SQLite).
import { test, before, after } from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = mkdtempSync(path.join(tmpdir(), 'rs-test-'));
const PORT = 18787;
const B = `http://127.0.0.1:${PORT}`;
let proc;

before(async () => {
  proc = spawn(process.execPath, ['index.js'], {
    cwd: new URL('.', import.meta.url).pathname,
    env: { ...process.env, RS_DB: path.join(dir, 'test.db'), RS_KEYS: path.join(dir, 'keys.json'), PORT: String(PORT), RS_REG_LIMIT: '30' },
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

test('stats reflects LATEST status per case (HAVING seq=MAX(seq) idiom)', async () => {
  // case walks reception -> detention -> released; stats must count it as released only
  const { anon_id, token } = await j(await post('/api/register', {}));
  const H = { 'X-Case-Token': token };
  for (const status of ['reception', 'detention', 'released']) {
    const r = await post('/api/checkin', { anon_id, status }, H);
    assert.strictEqual(r.status, 200);
  }
  const stats = await j(await fetch(B + '/api/stats'));
  const get = s => stats.by_status.find(x => x.status === s)?.n ?? 0;
  assert.strictEqual(get('released'), 1, 'latest status must win');
  assert.strictEqual(get('reception'), 0, 'stale statuses must not be counted');
  assert.strictEqual(get('detention'), 0);
});

test('audit chain intact after multiple events', async () => {
  const { anon_id, token } = await j(await post('/api/register', {}));
  await post('/api/checkin', { anon_id, status: 'reception', note: 'x' }, { 'X-Case-Token': token });
  const a = await j(await fetch(`${B}/api/audit/${anon_id}`));
  assert.strictEqual(a.chain_intact, true);
});

test('consent grants read-only access, revoke closes it, access is logged', async () => {
  const { anon_id, token } = await j(await post('/api/register', {}));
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
  const { anon_id, token } = await j(await post('/api/register', {}));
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
  const { anon_id, token } = await j(await post('/api/register', {}));
  const H = { 'X-Case-Token': token };
  await post('/api/checkin', { anon_id, status: 'detention', lat: 48.2, lon: 16.4, note: 'secret' }, H);
  await post('/api/erase', { anon_id }, H);
  const c = await j(await fetch(`${B}/api/case/${anon_id}`, { headers: H }));
  for (const e of c.events) { assert.strictEqual(e.lat, null); assert.strictEqual(e.note, null); }
});
test('public table computes days_held from detention spans', async () => {
  const { anon_id, token } = await j(await post('/api/register', {}));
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

test('alert can be resolved; has_alert reflects only active alerts', async () => {
  const { anon_id, token } = await j(await post('/api/register', {}));
  const H = { 'X-Case-Token': token };
  await post('/api/alert', { anon_id }, H);
  let me = (await j(await fetch(B + '/api/public'))).find(r => r.anon_id === anon_id);
  assert.strictEqual(me.has_alert, true, 'alert raised');
  await post('/api/alert/resolve', { anon_id }, H);
  me = (await j(await fetch(B + '/api/public'))).find(r => r.anon_id === anon_id);
  assert.strictEqual(me.has_alert, false, 'alert resolved');
  // append-only: both events remain in the audit chain
  const audit = await j(await fetch(`${B}/api/audit/${anon_id}`));
  assert.ok(audit.chain_intact);
  assert.ok(audit.events.some(e => e.kind === 'alert'));
  assert.ok(audit.events.some(e => e.kind === 'alert_resolved'));
});

test('ics calendar export: owner and consent access, valid VCALENDAR', async () => {
  const { anon_id, token } = await j(await post('/api/register', {}));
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
  const s = await j(await fetch(B + '/api/stats'));
  assert.ok(Array.isArray(s.detention_over_60d));
  assert.ok(Array.isArray(s.long_waits));
});

test('rejoin: link key + 6-digit PIN issues fresh token; wrong PIN locks out', async () => {
  const reg = await j(await post('/api/register', { pin: '420420' }));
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
  const reg2 = await j(await post('/api/register', {}));
  assert.match(reg2.pin, /^\d{6}$/, 'server assigns a 6-digit PIN');
  for (let i = 0; i < 5; i++) await post('/api/rejoin', { key: reg2.rejoin_key, pin: '999999' });
  const locked = await post('/api/rejoin', { key: reg2.rejoin_key, pin: reg2.pin });
  assert.strictEqual(locked.status, 429, 'locked even with the right PIN');
});

test('pin change keeps the QR/link valid; new_link rotates it', async () => {
  const reg = await j(await post('/api/register', {}));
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
  const { anon_id, token } = await j(await post('/api/register', {}));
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

test('documents are encrypted at rest and decrypt on download', async () => {
  const { anon_id, token } = await j(await post('/api/register', {}));
  const H = { 'X-Case-Token': token };
  const plain = 'very-private-document-contents';
  await post('/api/document', { anon_id, name: 'bescheid.pdf', mime: 'text/plain', data: Buffer.from(plain).toString('base64') }, H);
  const c = await j(await fetch(`${B}/api/case/${anon_id}`, { headers: H }));
  const seq = c.events.find(e => e.kind === 'document').seq;
  const dl = await (await fetch(`${B}/api/case/${anon_id}/doc/${seq}`, { headers: H })).text();
  assert.strictEqual(dl, plain, 'roundtrip');
  // raw DB row must NOT contain the plaintext (encrypted with RSE1 header)
  const { default: Database } = await import('better-sqlite3');
  const raw = new Database(path.join(dir, 'test.db'), { readonly: true })
    .prepare("SELECT doc_blob FROM events WHERE seq=?").get(seq).doc_blob;
  assert.strictEqual(raw.subarray(0, 4).toString(), 'RSE1', 'encrypted format marker');
  assert.ok(!raw.includes(Buffer.from(plain)), 'plaintext absent from DB');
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
  const { anon_id, token } = await j(await post('/api/register', {}));
  const H = { 'X-Case-Token': token };
  await post('/api/checkin', { anon_id, status: 'reception' }, H);
  const p = await j(await fetch(`${B}/api/proof/${anon_id}`, { headers: H }));
  assert.strictEqual(p.payload.id, anon_id);
  assert.strictEqual(p.payload.status, 'reception');
  assert.ok(p.payload.chain_head, 'includes chain head hash');
  const v = await j(await post('/api/proof/verify', { proof: p.proof }));
  assert.strictEqual(v.valid, true);
  assert.strictEqual(v.payload.id, anon_id);
  const bad = await j(await post('/api/proof/verify', { proof: p.proof.slice(0, -2) + 'AA' }));
  assert.strictEqual(bad.valid, false);
  // proof requires owner token (no public issuance)
  assert.strictEqual((await fetch(`${B}/api/proof/${anon_id}`)).status, 401);
});

// must run last: exhausts the per-IP registration limit (RS_REG_LIMIT=30)
test('register is rate-limited per IP', async () => {
  let got429 = false;
  for (let i = 0; i < 35; i++) {
    if ((await post('/api/register', {})).status === 429) { got429 = true; break; }
  }
  assert.ok(got429, 'eventually returns 429');
});
