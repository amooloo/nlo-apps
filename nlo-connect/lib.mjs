// NLO Connect: helpers shared by the server, its setup script and its tests. No dependencies: Node 20's own fetch and WebCrypto.
import { webcrypto as wc, createHmac, timingSafeEqual, randomBytes, createHash } from 'node:crypto';
const subtle = wc.subtle;
export const TE = new TextEncoder(), TD = new TextDecoder();
export const b64 = u => Buffer.from(u instanceof Uint8Array ? u : new Uint8Array(u)).toString('base64');
export const unb64 = s => new Uint8Array(Buffer.from(String(s), 'base64'));
export const b64u = buf => Buffer.from(buf).toString('base64url');

/* ---------- sealing, exactly as NLO Cases does it (core.js Crypto.sealTo / openFrom) ---------- */
const EC = { name: 'ECDH', namedCurve: 'P-256' };
async function boxKey(bits, info) {
  const hk = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: TE.encode(info) }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function importPrivJwk(jwk) { return subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d, ext: true }, EC, false, ['deriveBits']); }
export async function newKeyPair() {
  const p = await subtle.generateKey(EC, true, ['deriveBits']);
  const j = await subtle.exportKey('jwk', p.privateKey);
  return { pub: { kty: j.kty, crv: j.crv, x: j.x, y: j.y }, priv: { kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d } };
}
export async function sealTo(pub, bytes, info) {
  const pk = await subtle.importKey('jwk', { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y, ext: true }, EC, false, []);
  const eph = await subtle.generateKey(EC, true, ['deriveBits']);
  const bits = await subtle.deriveBits({ name: 'ECDH', public: pk }, eph.privateKey, 256);
  const k = await boxKey(bits, info), iv = wc.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: TE.encode(info) }, k, bytes);
  const e = await subtle.exportKey('jwk', eph.publicKey);
  return { epk: { kty: e.kty, crv: e.crv, x: e.x, y: e.y }, iv: b64(iv), ct: b64(ct) };
}
export async function openFrom(priv, box, info) {
  const e = box.epk;
  const epk = await subtle.importKey('jwk', { kty: e.kty, crv: e.crv, x: e.x, y: e.y, ext: true }, EC, false, []);
  const bits = await subtle.deriveBits({ name: 'ECDH', public: epk }, priv, 256);
  const k = await boxKey(bits, info);
  return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: TE.encode(info) }, k, unb64(box.ct)));
}
export async function sealJSONTo(pub, obj, info) { return sealTo(pub, TE.encode(JSON.stringify(obj)), info); }
export async function openJSONFrom(priv, box, info) { return JSON.parse(TD.decode(await openFrom(priv, box, info))); }

/* ---------- signed, stateless tokens (HMAC-SHA256); the purpose is part of what's signed ---------- */
export function sign(key, purpose, obj) {
  const body = b64u(JSON.stringify(obj));
  const mac = createHmac('sha256', key).update(purpose + '.' + body).digest('base64url');
  return body + '.' + mac;
}
export function verify(key, purpose, tok) {
  if (typeof tok !== 'string' || tok.length > 4000) return null;
  const i = tok.lastIndexOf('.'); if (i < 1) return null;
  const body = tok.slice(0, i), mac = Buffer.from(tok.slice(i + 1), 'base64url');
  const want = createHmac('sha256', key).update(purpose + '.' + body).digest();
  if (mac.length !== want.length || !timingSafeEqual(mac, want)) return null;
  try { const o = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); if (!o || typeof o !== 'object') return null; if (o.exp && Date.now() / 1000 > o.exp) return null; return o; } catch (e) { return null; }
}
export const s256 = v => createHash('sha256').update(v).digest('base64url');
export const randId = (n = 16) => randomBytes(n).toString('hex');

/* ---------- Firestore REST values <-> plain JS ---------- */
export function fromValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('referenceValue' in v) return v.referenceValue;
  return null;
}
export function fromFields(f) { const o = {}; for (const k of Object.keys(f || {})) o[k] = fromValue(f[k]); return o; }
export function toValue(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (x instanceof Date) return { timestampValue: x.toISOString() };
  if (typeof x === 'string') return { stringValue: x };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(toValue) } };
  return { mapValue: { fields: toFields(x) } };
}
export function toFields(o) { const f = {}; for (const k of Object.keys(o)) f[k] = toValue(o[k]); return f; }
