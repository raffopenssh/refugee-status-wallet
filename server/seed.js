// Seed realistic test data. Usage: node seed.js
import db, { sha256 } from './db.js';
import crypto from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rid = () => 'RS-' + [0, 1].map(() =>
  Array.from({ length: 4 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('')).join('-');

const centers = db.prepare('SELECT id, type, lat, lon FROM centers').all();
const pick = a => a[crypto.randomInt(a.length)];
const reception = centers.filter(c => c.type === 'reception');
const detention = centers.filter(c => c.type === 'detention');
const care = centers.filter(c => c.type === 'federal_care');

function appendAt(anon_id, ts, e, prev) {
  const payload = JSON.stringify({
    anon_id, ts, kind: e.kind, status: e.status ?? null,
    center_id: e.center_id ?? null, lat: e.lat ?? null, lon: e.lon ?? null,
    note: e.note ?? null, doc_name: null,
  });
  const hash = sha256(prev + payload);
  db.prepare(`INSERT INTO events (anon_id,ts,kind,status,center_id,lat,lon,note,prev_hash,hash)
    VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(anon_id, ts, e.kind, e.status ?? null, e.center_id ?? null,
      e.lat ?? null, e.lon ?? null, e.note ?? null, prev, hash);
  return hash;
}

// journey templates: [status, centerPool|null, dwell-days min..max]
const journeys = [
  [['reception', 'reception', 20, 90], ['free', null, 30, 120]],
  [['reception', 'reception', 30, 120], ['detention', 'detention', 60, 300], ['deported', null, 0, 1]],
  [['reception', 'reception', 14, 60], ['reception', 'care', 60, 200], ['released', null, 10, 60]],
  [['reception', 'reception', 10, 40], ['detention', 'detention', 30, 200], ['released', null, 20, 90]],
  [['reception', 'reception', 40, 150], ['unknown', null, 30, 90]],
  [['detention', 'detention', 100, 400], ['deported', null, 0, 1]],
  [['reception', 'care', 90, 300], ['free', null, 20, 100]],
];
const pools = { reception, detention, care };
const rand = (a, b) => a + crypto.randomInt(b - a + 1);
const jitter = () => (crypto.randomInt(2000) - 1000) / 10000;

const N = 28;
const tx = db.transaction(() => {
  for (let i = 0; i < N; i++) {
    const anon_id = rid();
    const start = Date.now() - rand(30, 540) * 864e5;
    // demo=1: seeded journeys are fiction and the public table says so.
    db.prepare('INSERT INTO cases (anon_id, token_hash, created_at, demo) VALUES (?,?,?,1)')
      .run(anon_id, sha256('test-' + anon_id), new Date(start).toISOString());
    let prev = 'GENESIS';
    let t = start;
    prev = appendAt(anon_id, new Date(t).toISOString(), { kind: 'registered', status: 'unknown' }, prev);
    for (const [status, poolName, dmin, dmax] of pick(journeys)) {
      const c = poolName ? pick(pools[poolName]) : null;
      const dwell = rand(dmin, dmax);
      // periodic check-ins every 5-20 days during this phase
      let phaseEnd = Math.min(t + dwell * 864e5, Date.now());
      while (t < phaseEnd) {
        prev = appendAt(anon_id, new Date(t).toISOString(), {
          kind: 'checkin', status,
          center_id: c?.id ?? null,
          lat: c ? c.lat + jitter() : null,
          lon: c ? c.lon + jitter() : null,
        }, prev);
        t += rand(5, 20) * 864e5;
      }
      if (phaseEnd >= Date.now()) break;
      t = phaseEnd;
    }
  }
});
tx();
console.log(`seeded ${N} cases,`, db.prepare('SELECT COUNT(*) c FROM events').get().c, 'events total');
