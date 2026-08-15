// Offline proof: verify rsp1.<b64u payload>.<b64u sig> Ed25519 proofs locally
// (WebCrypto), falling back to POST /api/proof/verify where Ed25519 is not
// supported. The public key is fetched once and cached so verification works
// offline afterwards.

export type ProofPayload = {
  v: number; id: string; iat: string; status: string;
  status_ts: string | null; center: string | null;
  chain_head: string | null; chain_len: number;
};

const b64uToBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export function parseProof(text: string): { body: string; sig: string; payload: ProofPayload } | null {
  const m = text.trim().match(/^rsp1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
  if (!m) return null;
  try { return { body: m[1], sig: m[2], payload: JSON.parse(new TextDecoder().decode(b64uToBytes(m[1]))) }; }
  catch { return null; }
}

export async function getProofKey(): Promise<string | null> {
  const cached = localStorage.getItem('proof_pubkey');
  try {
    const r = await fetch('/api/proof-key');
    if (r.ok) { const k = (await r.json()).public_key; localStorage.setItem('proof_pubkey', k); return k; }
  } catch { /* offline */ }
  return cached;
}

export async function verifyProof(text: string): Promise<{ valid: boolean; payload: ProofPayload | null; offline: boolean }> {
  const p = parseProof(text);
  if (!p) return { valid: false, payload: null, offline: false };
  const pub = await getProofKey();
  if (pub && 'crypto' in window && crypto.subtle) {
    try {
      const key = await crypto.subtle.importKey('raw', b64uToBytes(pub) as unknown as ArrayBuffer, { name: 'Ed25519' }, false, ['verify']);
      const valid = await crypto.subtle.verify('Ed25519', key,
        b64uToBytes(p.sig) as unknown as ArrayBuffer, new TextEncoder().encode(`rsp1.${p.body}`));
      return { valid, payload: valid ? p.payload : null, offline: true };
    } catch { /* Ed25519 unsupported -> server fallback */ }
  }
  try {
    const r = await fetch('/api/proof/verify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proof: text.trim() }),
    });
    const d = await r.json();
    return { valid: !!d.valid, payload: d.payload, offline: false };
  } catch {
    return { valid: false, payload: null, offline: false };
  }
}
