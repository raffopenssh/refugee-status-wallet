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

// Per-case subkey: HKDF(master, anon_id). A leaked subkey exposes one case only.
function caseKey(anonId) {
  return Buffer.from(crypto.hkdfSync('sha256', MASTER, Buffer.alloc(0), `rs-doc:${anonId}`, 32));
}

// AES-256-GCM, format: 'RSE1' | iv(12) | tag(16) | ciphertext.
// Encryption at rest: protects the SQLite file and its backups from exfiltration.
// (Not end-to-end: consent-code downloads and token rotation require the server
// to decrypt; see AGENTS.md.)
const MAGIC = Buffer.from('RSE1');
export function encryptDoc(anonId, plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', caseKey(anonId), iv);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), ct]);
}
export function decryptDoc(anonId, blob) {
  if (!blob || blob.length < 32 || !blob.subarray(0, 4).equals(MAGIC)) return blob; // legacy plaintext rows
  const iv = blob.subarray(4, 16), tag = blob.subarray(16, 32), ct = blob.subarray(32);
  const d = crypto.createDecipheriv('aes-256-gcm', caseKey(anonId), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);
}

// Offline proof: compact signed snapshot the refugee can show as a QR code.
// Format: rsp1.<b64url(payload json)>.<b64url(ed25519 sig)>
const b64u = (b) => Buffer.from(b).toString('base64url');
export function signProof(payload) {
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.sign(null, Buffer.from(`rsp1.${body}`), SIGN_KEY);
  return `rsp1.${body}.${b64u(sig)}`;
}
