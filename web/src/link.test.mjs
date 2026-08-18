// Tests for link.ts -- the module that decides where credentials live.
//
// Worth testing directly because the failure modes are silent and serious: a
// regression here does not throw, it just puts a working rejoin key back into a
// query string, where it is sent to the server and written to logs nobody can
// erase. And the legacy branch must keep working forever -- printed invite
// stickers carrying `/?invite=KEY` cannot be recalled.
//
// Run: cd web && npx tsx src/link.test.mjs
import test from 'node:test';
import assert from 'node:assert';

const SRC = new URL('./link.ts', import.meta.url).pathname;

// link.ts reads location once at module load, so each case needs a fresh import.
let n = 0;
async function load(hash, search = '') {
  globalThis.location = { hash, search, origin: 'https://x.test', pathname: '/' };
  const seen = [];
  globalThis.history = { replaceState: (_a, _b, url) => seen.push(url) };
  const m = await import(`${SRC}?case=${n++}`);
  return { ...m, seen };
}

test('a credential in the fragment is read', async () => {
  const m = await load('#?rejoin=ABC');
  assert.deepStrictEqual(m.creds, { rejoin: 'ABC' });
  assert.strictEqual(m.credsCameFromQuery, false);
});

test('a route and a credential can share the fragment', async () => {
  const m = await load('#/mycase/docs?rejoin=ABC');
  assert.strictEqual(m.creds.rejoin, 'ABC');
  m.scrubUrl();
  // The screen address survives; the key does not.
  assert.strictEqual(m.seen.at(-1), '/#/mycase/docs');
});

test('a legacy query-string link still works, and is flagged as legacy', async () => {
  const m = await load('', '?invite=STICKER1');
  assert.strictEqual(m.creds.invite, 'STICKER1', 'printed stickers must keep working');
  assert.strictEqual(m.credsCameFromQuery, true, 'and must be reported as the old kind');
});

test('scrubUrl removes a consumed query string so a reload cannot resend it', async () => {
  const m = await load('#/mycase', '?rejoin=ABC');
  m.scrubUrl();
  const url = m.seen.at(-1);
  assert.ok(!url.includes('rejoin'), `key must be gone from ${url}`);
  assert.ok(!url.includes('?'), 'no query string at all');
  assert.strictEqual(url, '/#/mycase');
});

test('a bare hash without ? is still parsed (shorteners drop it)', async () => {
  const m = await load('#rejoin=ABC');
  assert.strictEqual(m.creds.rejoin, 'ABC');
});

test('a plain route is not mistaken for credentials', async () => {
  const m = await load('#/centers/directory');
  assert.deepStrictEqual(m.creds, {});
});

test('the fragment wins when a link carries both', async () => {
  const m = await load('#?rejoin=NEW', '?rejoin=OLD');
  assert.strictEqual(m.creds.rejoin, 'NEW');
});

test('every generated link puts the secret after the #', async () => {
  const m = await load('');
  for (const url of [
    m.credLink('rejoin', 'K1'),
    m.credLink('invite', 'K2'),
    m.shareLink('RS-AAAA-BBBB', 'CODE1'),
    m.caseLink('RS-AAAA-BBBB'),
  ]) {
    const [before] = url.split('#');
    assert.ok(!before.includes('?'), `no query string before the #: ${url}`);
    assert.ok(url.includes('#?'), `credential must sit in the fragment: ${url}`);
  }
});

test('generated links are escaped, so a key cannot forge another field', async () => {
  const m = await load('');
  assert.ok(!m.credLink('rejoin', 'a&share=evil').includes('&share=evil'));
});
