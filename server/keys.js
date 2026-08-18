// Server key material: document-encryption master key + Ed25519 signing key.
// Lives in server/keys.json (mode 600, gitignored). Losing this file makes
// stored documents unreadable and invalidates issued offline proofs — back it up
// like the database itself.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KEYFILE = process.env.RS_KEYS || path.join(__dirname, 'keys.json');

function load() {
  if (fs.existsSync(KEYFILE)) return JSON.parse(fs.readFileSync(KEYFILE, 'utf8'));
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const data = {
    master_key: crypto.randomBytes(32).toString('hex'),
    sign_private_pem: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    sign_public_raw: publicKey.export({ format: 'jwk' }).x, // base64url raw 32-byte key (WebCrypto-importable)
  };
  fs.writeFileSync(KEYFILE, JSON.stringify(data, null, 2), { mode: 0o600 });
  return data;
}

const K = load();
const MASTER = Buffer.from(K.master_key, 'hex');
const SIGN_KEY = crypto.createPrivateKey(K.sign_private_pem);
export const SIGN_PUB_RAW = K.sign_public_raw;

// --- Key hierarchy ------------------------------------------------------------
//
//   master key (keys.json, never in the DB)
//     |- KEK        wraps per-case data-encryption keys
//     `- legacy per-case subkey (HKDF), for blobs written before wrapped keys
//
// Every case has a random 32-byte DEK, stored only wrapped by the KEK in
// `case_keys` (see db.js). All personal data a person types or measures — GPS,
// notes, document names and bytes, appointment titles — is sealed with that DEK
// and with nothing else. Erasure destroys the wrapped DEK, which makes the
// remaining ciphertext unreadable to us, to a stolen backup, and to anyone who
// later shows up with a court order: there is no second copy of the key. That is
// the difference between blanking a column in the live database and erasure.
const KEK = Buffer.from(crypto.hkdfSync('sha256', MASTER, Buffer.alloc(0), 'rs-kek:v1', 32));

// Legacy per-case subkey: HKDF(master, anon_id). Deterministic, therefore *not*
// shreddable — which is exactly why it was replaced. Kept for reading 'RSE1'
// blobs written before the migration.
function legacyKey(anonId) {
  return Buffer.from(crypto.hkdfSync('sha256', MASTER, Buffer.alloc(0), `rs-doc:${anonId}`, 32));
}

// Public, non-secret name for the operator's own key material. Truncated
// sha256 of the master key: it identifies *which* key opened a case in a
// timeline entry (and would change if the key were ever rotated or replaced),
// while revealing nothing that helps anyone open anything. Displayed to users,
// so it must stay stable across restarts — it is derived, not generated.
export const OPERATOR_KEY_REF = 'OP-' +
  crypto.createHash('sha256').update('rs-keyref:v1').update(MASTER).digest('hex').slice(0, 4).toUpperCase();

export function newDek() { return crypto.randomBytes(32); }

// A wrapped DEK is bound to its case id (AAD), so a wrapped key lifted from one
// row cannot be pasted into another case's row to read that case.
export function wrapDek(anonId, dek) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KEK, iv);
  c.setAAD(Buffer.from(`case:${anonId}`));
  const ct = Buffer.concat([c.update(dek), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}
export function unwrapDek(anonId, wrapped) {
  if (!wrapped || wrapped.length !== 60) return null;
  const d = crypto.createDecipheriv('aes-256-gcm', KEK, wrapped.subarray(0, 12));
  d.setAAD(Buffer.from(`case:${anonId}`));
  d.setAuthTag(wrapped.subarray(12, 28));
  try { return Buffer.concat([d.update(wrapped.subarray(28)), d.final()]); }
  catch { return null; }
}

// AES-256-GCM, format: magic | iv(12) | tag(16) | ciphertext.
// 'RSE2' = sealed with the case's wrapped DEK (shreddable).
// 'RSE1' = legacy, sealed with the deterministic subkey (read-only path).
// Not end-to-end: consent-code downloads require the server to decrypt while
// the case is alive; see AGENTS.md.
const MAGIC2 = Buffer.from('RSE2');
const MAGIC1 = Buffer.from('RSE1');

export function seal(key, plain, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (aad) c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC2, iv, c.getAuthTag(), ct]);
}

// Returns null when the data cannot be opened — the normal state after erasure.
// Callers must treat null as "gone", never as an error to retry.
export function open(key, blob, aad, anonId) {
  if (!blob || blob.length < 32) return blob || null;
  const magic = blob.subarray(0, 4);
  let k = key;
  if (magic.equals(MAGIC1)) k = anonId ? legacyKey(anonId) : null;
  else if (!magic.equals(MAGIC2)) return blob; // pre-encryption plaintext row
  if (!k) return null;
  const d = crypto.createDecipheriv('aes-256-gcm', k, blob.subarray(4, 16));
  if (aad && magic.equals(MAGIC2)) d.setAAD(Buffer.from(aad));
  d.setAuthTag(blob.subarray(16, 32));
  try { return Buffer.concat([d.update(blob.subarray(32)), d.final()]); }
  catch { return null; }
}

// Offline proof: compact signed snapshot the refugee can show as a QR code.
// Format: rsp1.<b64url(payload json)>.<b64url(ed25519 sig)>
const b64u = (b) => Buffer.from(b).toString('base64url');
export function signProof(payload) {
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.sign(null, Buffer.from(`rsp1.${body}`), SIGN_KEY);
  return `rsp1.${body}.${b64u(sig)}`;
}
