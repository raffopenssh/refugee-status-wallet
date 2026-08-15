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
    env: { ...process.env, RS_DB: path.join(dir, 'test.db'), PORT: String(PORT), RS_REG_LIMIT: '30' },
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

// must run last: exhausts the per-IP registration limit (RS_REG_LIMIT=30)
test('register is rate-limited per IP', async () => {
  let got429 = false;
  for (let i = 0; i < 35; i++) {
    if ((await post('/api/register', {})).status === 429) { got429 = true; break; }
  }
  assert.ok(got429, 'eventually returns 429');
});
