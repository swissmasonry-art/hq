// Shared by HQ and the phone page. The relay only ever sees the token and sealed frames.
// Each frame carries its sender and time: an old, repeated or reflected frame is refused.
const MAX_AGE_MS = 5 * 60 * 1000;
const MAX_AHEAD_MS = 60 * 1000;
const bytes = (text) => new TextEncoder().encode(text);

function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const hash = async (label, secret) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(`${label}:${secret}`)));

export const tokenOf = async (secret) => toB64(await hash('hq-token', secret));
// The PIN is part of the key and never travels: the link alone opens nothing.
const KDF = { name: 'PBKDF2', hash: 'SHA-256', salt: bytes('hq-phone'), iterations: 600000 };
const kdfBase = (secret, pin, use) => crypto.subtle.importKey('raw', bytes(`hq-key:${secret}:${pin}`), 'PBKDF2', false, [use]);
export async function keyOf(secret, pin) {
  return crypto.subtle.deriveKey(KDF, await kdfBase(secret, pin, 'deriveKey'), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
// The same key as raw bits, for the phone to keep beside its pairing (which already holds the code and PIN it comes
// from): a visit then skips the 600,000 rounds, about a second on a phone.
export async function keyBits(secret, pin) {
  return toB64(new Uint8Array(await crypto.subtle.deriveBits(KDF, await kdfBase(secret, pin, 'deriveBits'), 256)));
}
export const keyFromBits = (b64) => crypto.subtle.importKey('raw', fromB64(b64), 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function seal(key, data, from) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes(JSON.stringify({ ...data, from, at: Date.now() }))));
  const out = new Uint8Array(12 + body.length);
  out.set(iv);
  out.set(body, 12);
  return toB64(out);
}

export async function open(key, frame, from, seen, since = 0) {
  const raw = fromB64(frame);
  const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, key, raw.subarray(12));
  const msg = JSON.parse(new TextDecoder().decode(body));
  const now = Date.now();
  for (const [old, at] of seen) if (now - at > 2 * MAX_AGE_MS) seen.delete(old); // twice: a clock running ahead must not outlive the list
  // The 12-byte IV, from the decoded bytes: atob forgives spaces and +/ for -_, so the text could be re-spelled and replayed.
  const iv = toB64(raw.subarray(0, 12));
  if (msg.from !== from || msg.at < since || msg.at > now + MAX_AHEAD_MS || now - msg.at > MAX_AGE_MS || seen.has(iv)) throw new Error('stale');
  seen.set(iv, now);
  return msg;
}
