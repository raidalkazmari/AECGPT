// إشعارات APNs (Apple Push Notification service) عبر Cloudflare Worker.
// مصادقة بالتوكن (JWT ES256) بمفتاح .p8 من حساب المطور — بلا شهادات.
import { b64urlEncode } from "./license.js";

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

// بيئة APNs: production لبناء TestFlight/App Store
const APNS_HOST = "https://api.push.apple.com";

// ---- قراءة مفتاح .p8 (PKCS8) ----
function pemToPkcs8(pem) {
  const body = (pem || "")
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

async function importSigningKey(p8Pem) {
  return subtle.importKey(
    "pkcs8", pemToPkcs8(p8Pem),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]
  );
}

// ---- توكن مصادقة APNs (صالح ~ساعة، نعيد استخدامه) ----
async function makeProviderToken(env) {
  const header = { alg: "ES256", kid: env.APNS_KEY_ID };
  const payload = { iss: env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) };
  const signingInput =
    b64urlEncode(enc.encode(JSON.stringify(header))) + "." +
    b64urlEncode(enc.encode(JSON.stringify(payload)));
  const key = await importSigningKey(env.APNS_KEY);
  // ECDSA في Web Crypto يُرجع التوقيع الخام (r||s) وهو ما يحتاجه JWS تمامًا
  const sig = new Uint8Array(
    await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(signingInput))
  );
  return signingInput + "." + b64urlEncode(sig);
}

// هل الإعدادات (المفاتيح السرية) جاهزة؟
export function pushConfigured(env) {
  return !!(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_TOPIC);
}

// ---- إرسال إشعار لجهاز واحد ----
// يُرجع: { ok } أو { ok:false, status, reason, gone } (gone = التوكن لم يعد صالحًا فنحذفه)
async function sendOne(token, deviceToken, body, env, silent = false) {
  const res = await fetch(`${APNS_HOST}/3/device/${deviceToken}`, {
    method: "POST",
    headers: {
      authorization: "bearer " + token,
      "apns-topic": env.APNS_TOPIC,
      // الصامت: background بأولوية 5 (شرط Apple)، والعادي: alert بأولوية 10
      "apns-push-type": silent ? "background" : "alert",
      "apns-priority": silent ? "5" : "10",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (res.status === 200) return { ok: true };
  let reason = "";
  try { reason = (await res.json()).reason || ""; } catch {}
  // 410 = Unregistered، أو BadDeviceToken: نحذف التوكن
  const gone = res.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered";
  return { ok: false, status: res.status, reason, gone };
}

// ---- إرسال لإشعار عام لعدة أجهزة ----
// deviceTokens: مصفوفة سلاسل. يُرجع { sent, failed, gone: [توكنات يجب حذفها] }
export async function sendToAll(deviceTokens, { title, body: text }, env) {
  const providerToken = await makeProviderToken(env);
  const payload = { aps: { alert: { title, body: text }, sound: "default" } };
  let sent = 0, failed = 0;
  const gone = [];
  // دفعات صغيرة حتى لا نفتح اتصالات كثيرة دفعة واحدة
  for (let i = 0; i < deviceTokens.length; i += 20) {
    const batch = deviceTokens.slice(i, i + 20);
    const results = await Promise.all(
      batch.map((dt) => sendOne(providerToken, dt, payload, env).catch(() => ({ ok: false })))
    );
    results.forEach((r, j) => {
      if (r.ok) sent++;
      else { failed++; if (r.gone) gone.push(batch[j]); }
    });
  }
  return { sent, failed, gone };
}

// ---- إشعار صامت (بدون صوت ولا نص): يوقظ التطبيق ليفحص حالة الحساب ----
export async function sendSilent(deviceTokens, env) {
  if (!deviceTokens.length) return { sent: 0, failed: 0, gone: [] };
  const providerToken = await makeProviderToken(env);
  const payload = { aps: { "content-available": 1 }, abofahad: "recheck" };
  let sent = 0, failed = 0;
  const gone = [];
  for (let i = 0; i < deviceTokens.length; i += 20) {
    const batch = deviceTokens.slice(i, i + 20);
    const results = await Promise.all(
      batch.map((dt) => sendOne(providerToken, dt, payload, env, true).catch(() => ({ ok: false })))
    );
    results.forEach((r, j) => {
      if (r.ok) sent++;
      else { failed++; if (r.gone) gone.push(batch[j]); }
    });
  }
  return { sent, failed, gone };
}

// توقيع JWT عام بمفتاح .p8 (يُستخدم لـ App Store Connect API)
export async function signES256(p8Pem, header, payload) {
  const signingInput =
    b64urlEncode(enc.encode(JSON.stringify(header))) + "." +
    b64urlEncode(enc.encode(JSON.stringify(payload)));
  const key = await importSigningKey(p8Pem);
  const sig = new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(signingInput)));
  return signingInput + "." + b64urlEncode(sig);
}
