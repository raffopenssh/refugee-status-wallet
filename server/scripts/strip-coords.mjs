// One-off migration: remove coordinates from every existing check-in.
//
// The app stopped sending and storing positions, but rows written before that
// still hold a lat/lon inside their sealed private blob. Leaving them would make
// the privacy notice false ("we store no coordinates") for exactly the people who
// used the app earliest, so we take them out.
//
// Coordinates sit under the commitment that makes the chain tamper-evident, so
// they cannot just be blanked: priv_commit and every following hash have to be
// recomputed. That is acceptable here and ONLY here, because these rows are test
// data. On real data, silently rewriting a chain is exactly what the chain exists
// to detect, and the honest route would be a documented caveat instead.
//
// Usage: node scripts/strip-coords.mjs <db-path> [--apply]
import Database from 'better-sqlite3';
import crypto from 'node:crypto';

const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
const [, , dbPath, ...flags] = process.argv;
const APPLY = flags.includes('--apply');
if (!dbPath) { console.error('usage: node scripts/strip-coords.mjs <db-path> [--apply]'); process.exit(1); }

process.env.RS_DB = dbPath;
const { caseDek, sealPriv, readPriv } = await import('../db.js');
const db = new Database(dbPath);

const cases = db.prepare('SELECT anon_id FROM cases ORDER BY anon_id').all();
let touched = 0, rechained = 0, keyless = 0;

const upd = db.prepare(`UPDATE events SET priv=@priv, priv_salt=@priv_salt,
  priv_commit=@priv_commit, payload_v=2, lat=NULL, lon=NULL, cell_hash=NULL,
  prev_hash=@prev_hash, hash=@hash WHERE seq=@seq`);

const work = () => {
  for (const { anon_id } of cases) {
    const dek = caseDek(anon_id);
    const rows = db.prepare('SELECT * FROM events WHERE anon_id=? ORDER BY seq ASC').all(anon_id);
    let prev = 'GENESIS';
    for (const row of rows) {
      const priv = readPriv(row, dek);
      if (priv.lat != null || priv.lon != null || row.lat != null
          || row.lon != null || row.cell_hash != null) touched++;
      if (!dek && row.priv) keyless++;   // erased case: blob already unreadable

      let { priv: sealed, priv_salt, priv_commit } = row;
      // Reseal only what we can actually open. An erased case keeps its opaque
      // blob: its key is gone, so anything inside is already unrecoverable.
      if (dek && row.priv && !row.redacted) {
        ({ priv: sealed, priv_salt, priv_commit } = sealPriv(dek, {
          lat: null, lon: null, note: priv.note ?? null,
          doc_name: priv.doc_name ?? null, doc_mime: priv.doc_mime ?? null,
          doc_type: priv.doc_type ?? null,
        }, anon_id, row.ts));
      }

      const payload = JSON.stringify({
        anon_id, ts: row.ts, kind: row.kind, status: row.status ?? null,
        center_id: row.center_id ?? null, priv_commit,
      });
      const hash = sha256(prev + payload);
      if (hash !== row.hash || prev !== row.prev_hash) rechained++;
      if (APPLY) upd.run({ seq: row.seq, priv: sealed, priv_salt, priv_commit, prev_hash: prev, hash });
      prev = hash;
    }
  }
};

if (APPLY) db.transaction(work)(); else work();

console.log(APPLY ? 'APPLIED' : 'DRY RUN (pass --apply to write)');
console.log('  cases              :', cases.length);
console.log('  events with coords :', touched);
console.log('  events rehashed    :', rechained);
console.log('  sealed but keyless :', keyless, '(erased cases; coords already unrecoverable)');
