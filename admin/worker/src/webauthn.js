// Passkey (Face ID / Touch ID) — تحقق WebAuthn بسيط بدون مكتبات
// يدعم مفاتيح ES256 (وهي اللي تستخدمها أجهزة Apple)
const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

export function b64url(bytes) {
  let s = "";
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64url(str) {
  const s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ---- CBOR (القدر اللي نحتاجه فقط) ----
function cborDecode(bytes) {
  let pos = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  function len(info) {
    if (info < 24) return info;
    if (info === 24) return bytes[pos++];
    if (info === 25) { const v = view.getUint16(pos); pos += 2; return v; }
    if (info === 26) { const v = view.getUint32(pos); pos += 4; return v; }
    if (info === 27) { const v = Number(view.getBigUint64(pos)); pos += 8; return v; }
    throw new Error("cbor len");
  }
  function item() {
    const b = bytes[pos++];
    const major = b >> 5, info = b & 31;
    switch (major) {
      case 0: return len(info);
      case 1: return -1 - len(info);
      case 2: { const n = len(info); const v = bytes.slice(pos, pos + n); pos += n; return v; }
      case 3: { const n = len(info); const v = new TextDecoder().decode(bytes.slice(pos, pos + n)); pos += n; return v; }
      case 4: { const n = len(info); const a = []; for (let i = 0; i < n; i++) a.push(item()); return a; }
      case 5: { const n = len(info); const m = new Map(); for (let i = 0; i < n; i++) { const k = item(); m.set(k, item()); } return m; }
      case 7: if (info === 20) return false; if (info === 21) return true; if (info === 22) return null; throw new Error("cbor simple");
      default: throw new Error("cbor type " + major);
    }
  }
  return item();
}

async function sha256(bytes) { return new Uint8Array(await subtle.digest("SHA-256", bytes)); }
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

function checkClient(clientDataJSON, type, challenge, origin) {
  const c = JSON.parse(new TextDecoder().decode(unb64url(clientDataJSON)));
  if (c.type !== type) return "type";
  if (c.challenge !== challenge) return "challenge";
  if (c.origin !== origin) return "origin";
  return "";
}

// ---- التسجيل ----
export async function verifyRegistration({ challenge, rpId, origin, clientDataJSON, attestationObject }) {
  try {
    const bad = checkClient(clientDataJSON, "webauthn.create", challenge, origin);
    if (bad) return { ok: false, error: bad };
    const att = cborDecode(unb64url(attestationObject));
    const auth = att.get("authData");
    if (!eq(auth.slice(0, 32), await sha256(enc.encode(rpId)))) return { ok: false, error: "rp" };
    const flags = auth[32];
    if (!(flags & 0x01) || !(flags & 0x04) || !(flags & 0x40)) return { ok: false, error: "flags" };
    const signCount = new DataView(auth.buffer, auth.byteOffset).getUint32(33);
    const credLen = (auth[53] << 8) | auth[54];
    const credId = auth.slice(55, 55 + credLen);
    const cose = cborDecode(auth.slice(55 + credLen));
    if (cose.get(3) !== -7 || cose.get(1) !== 2) return { ok: false, error: "alg" };
    const publicJwk = { kty: "EC", crv: "P-256", x: b64url(cose.get(-2)), y: b64url(cose.get(-3)), ext: true };
    return { ok: true, credentialId: b64url(credId), publicJwk, signCount };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}

// DER (توقيع المتصفح) ← r||s (اللي تحتاجه Web Crypto)
function derToRaw(der) {
  let p = 2;
  if (der[1] & 0x80) p = 2 + (der[1] & 0x7f);
  const read = () => {
    p++; // 0x02
    const n = der[p++];
    let v = der.slice(p, p + n); p += n;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    const out = new Uint8Array(32); out.set(v, 32 - v.length); return out;
  };
  const r = read(), s = read();
  const raw = new Uint8Array(64); raw.set(r); raw.set(s, 32); return raw;
}

// ---- الدخول / التأكيد ----
export async function verifyAssertion({ publicJwk, challenge, rpId, origin, clientDataJSON, authenticatorData, signature }) {
  try {
    if (checkClient(clientDataJSON, "webauthn.get", challenge, origin)) return { ok: false };
    const auth = unb64url(authenticatorData);
    if (!eq(auth.slice(0, 32), await sha256(enc.encode(rpId)))) return { ok: false };
    if (!(auth[32] & 0x01) || !(auth[32] & 0x04)) return { ok: false };
    const signCount = new DataView(auth.buffer, auth.byteOffset).getUint32(33);
    const data = new Uint8Array(auth.length + 32);
    data.set(auth); data.set(await sha256(unb64url(clientDataJSON)), auth.length);
    const key = await subtle.importKey("jwk", publicJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const ok = await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, derToRaw(unb64url(signature)), data);
    return { ok, signCount };
  } catch { return { ok: false }; }
}
