// منطق التراخيص والتشفير — مشترك بين Worker والاختبارات (يعمل في Cloudflare و Node).
// التوقيع Ed25519: المفتاح الخاص في الخادم فقط، والعام داخل التطبيق يتحقق ولا يقدر يزوّر.

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

// ---- Base64url (بدون حشو) ----
export function b64urlEncode(bytes) {
  let bin = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function b64urlDecode(str) {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ---- توليد زوج مفاتيح ----
// بعض بيئات Cloudflare تستخدم الاسم القياسي "Ed25519"، وبعضها القديم "NODE-ED25519".
// نجرّب القياسي أولًا ثم البديل، فيعمل في الحالتين. المفاتيح نفسها متطابقة (نفس البايتات).
const ED_ALGOS = [{ name: "Ed25519" }, { name: "NODE-ED25519", namedCurve: "NODE-ED25519" }];
const crvFor = (algo) => (algo.name === "NODE-ED25519" ? "NODE-ED25519" : "Ed25519");

export async function generateKeypair() {
  let lastErr;
  for (const algo of ED_ALGOS) {
    try {
      const kp = await subtle.generateKey(algo, true, ["sign", "verify"]);
      const priv = await subtle.exportKey("jwk", kp.privateKey);
      const pub = await subtle.exportKey("jwk", kp.publicKey);
      // نخزّن crv قياسيًا حتى يفهمه التطبيق
      return { privateJwk: { ...priv, crv: "Ed25519" }, publicJwk: pub, publicKeyB64url: pub.x };
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

async function importPrivate(jwk) {
  let lastErr;
  for (const algo of ED_ALGOS) {
    try { return await subtle.importKey("jwk", { ...jwk, crv: crvFor(algo) }, algo, false, ["sign"]); }
    catch (e) { lastErr = e; }
  }
  throw lastErr;
}
export async function importPublicFromB64url(x) {
  let lastErr;
  for (const algo of ED_ALGOS) {
    try { return await subtle.importKey("jwk", { kty: "OKP", crv: crvFor(algo), x }, algo, false, ["verify"]); }
    catch (e) { lastErr = e; }
  }
  throw lastErr;
}
const edName = (key) => key.algorithm && key.algorithm.name ? key.algorithm.name : "Ed25519";

// ---- رقم الجهاز: عرض ودّي ثابت من معرّف الجهاز ----
// الحروف واضحة (بدون O/0/I/1) حتى لا تختلط عند النسخ.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export async function deviceCodeFromRaw(rawId) {
  const digest = new Uint8Array(await subtle.digest("SHA-256", enc.encode("AECGPT-DEVICE|" + rawId)));
  let bits = 0, value = 0, out = "";
  for (let i = 0; i < digest.length && out.length < 16; i++) {
    value = (value << 8) | digest[i];
    bits += 8;
    while (bits >= 5 && out.length < 16) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return "AEC-" + out.replace(/(.{4})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4");
}

// الصيغة القانونية للترخيص التي نوقّع عليها (ترتيب ثابت)
function canonical(payload) {
  return enc.encode(
    [payload.v, payload.id, payload.device, payload.name, payload.wm, payload.iat].join("\n")
  );
}

// ---- إصدار كود تفعيل موقّع ----
// الكود الذي يلصقه الصديق = base64url(payload).base64url(signature)
export async function issueCode({ privateJwk, id, device, name, watermark, issuedAt }) {
  const payload = { v: 1, id, device, name: name || "", wm: watermark, iat: issuedAt };
  const key = await importPrivate(privateJwk);
  const sig = new Uint8Array(await subtle.sign({ name: edName(key) }, key, canonical(payload)));
  return b64urlEncode(enc.encode(JSON.stringify(payload))) + "." + b64urlEncode(sig);
}

// ---- التحقق من كود (نفس ما يفعله التطبيق) ----
export async function verifyCode(code, publicKeyB64url) {
  const dot = code.indexOf(".");
  if (dot < 0) return { ok: false, reason: "صيغة غير صحيحة" };
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(b64urlDecode(code.slice(0, dot))));
  } catch {
    return { ok: false, reason: "تعذّر قراءة الكود" };
  }
  const sig = b64urlDecode(code.slice(dot + 1));
  const pub = await importPublicFromB64url(publicKeyB64url);
  const ok = await subtle.verify({ name: edName(pub) }, pub, sig, canonical(payload));
  if (!ok) return { ok: false, reason: "التوقيع غير صالح" };
  return { ok: true, payload };
}

// ---- كلمة مرور المالك: PBKDF2 ----
export async function hashPassword(password, saltB64url) {
  const salt = saltB64url ? b64urlDecode(saltB64url) : crypto.getRandomValues(new Uint8Array(16));
  const key = await subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256
  );
  return { salt: b64urlEncode(salt), hash: b64urlEncode(new Uint8Array(bits)) };
}
export async function verifyPassword(password, saltB64url, hashB64url) {
  const { hash } = await hashPassword(password, saltB64url);
  return timingSafeEqual(hash, hashB64url);
}
export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---- جلسة المالك: رمز موقّع بـ HMAC (سر الخادم) ----
async function hmacKey(secretB64url) {
  return subtle.importKey("raw", b64urlDecode(secretB64url), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function makeSession(secretB64url, ttlSeconds = 60 * 60 * 12) {
  const exp = Date.now() + ttlSeconds * 1000;
  const body = b64urlEncode(enc.encode(JSON.stringify({ exp })));
  const sig = b64urlEncode(new Uint8Array(await subtle.sign("HMAC", await hmacKey(secretB64url), enc.encode(body))));
  return body + "." + sig;
}
export async function checkSession(token, secretB64url) {
  if (!token || token.indexOf(".") < 0) return false;
  try {
    const [body, sig] = token.split(".");
    const ok = await subtle.verify("HMAC", await hmacKey(secretB64url), b64urlDecode(sig), enc.encode(body));
    if (!ok) return false;
    return JSON.parse(new TextDecoder().decode(b64urlDecode(body))).exp > Date.now();
  } catch {
    return false;
  }
}

export function randomId(bytes = 9) {
  return b64urlEncode(crypto.getRandomValues(new Uint8Array(bytes)));
}
