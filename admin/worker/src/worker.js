// AECGPT — خادم التراخيص (Cloudflare Worker + D1)
// يخدم لوحة التحكم (ملفات public) و واجهة API على /api/*
import * as L from "./license.js";
import * as Push from "./push.js";

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extra },
  });

// CORS لنقطة الفحص التي يناديها التطبيق
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") return new Response(null, { headers: cors });

    try {
      if (path.startsWith("/api/")) return await api(request, env, url);
    } catch (e) {
      return json({ error: "server", detail: String(e && e.message || e) }, 500, cors);
    }

    // لوحة التحكم على /admin (الصفحة الرئيسية / صارت صفحة التعريف)
    if (env.ASSETS && (path === "/admin" || path === "/admin/"))
      return env.ASSETS.fetch(new Request(new URL("/admin.html", url), request));

    // كل شيء آخر: ملفات الموقع
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
  },
};

// ---- تخزين الإعدادات (جدول meta) ----
async function meta(env, key) {
  const row = await env.DB.prepare("SELECT value FROM meta WHERE key=?").bind(key).first();
  return row ? row.value : null;
}
async function setMeta(env, key, value) {
  await env.DB.prepare("INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(key, value).run();
}

async function requireOwner(request, env) {
  const secret = await meta(env, "session_secret");
  if (!secret) return false;
  const auth = request.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  return L.checkSession(token, secret);
}

// ترقية قاعدة البيانات: عمود وقت التفعيل (مرة واحدة لكل تشغيل للـ Worker)
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  const { results } = await env.DB.prepare("PRAGMA table_info(licenses)").all();
  if (!results.some((c) => c.name === "activated_at")) {
    await env.DB.prepare("ALTER TABLE licenses ADD COLUMN activated_at INTEGER").run();
    // التراخيص اللي سبق وفحصت: أقرب تقدير لوقت تفعيلها هو وقت إصدارها
    await env.DB.prepare("UPDATE licenses SET activated_at=issued_at WHERE checks>0 AND activated_at IS NULL").run();
  }
  // جدول توكنات الإشعارات (APNs)
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS push_tokens (token TEXT PRIMARY KEY, license_id TEXT, device TEXT, updated_at INTEGER)"
  ).run();
  schemaReady = true;
}

async function api(request, env, url) {
  const path = url.pathname;
  await ensureSchema(env);
  const body = request.method === "POST" || request.method === "DELETE"
    ? await request.json().catch(() => ({})) : {};

  // حالة الإعداد
  if (path === "/api/status" && request.method === "GET") {
    return json({ initialized: (await meta(env, "initialized")) === "1" }, 200, cors);
  }

  // المفتاح العام (علني — يُدمج في التطبيق)
  if (path === "/api/pubkey" && request.method === "GET") {
    const pub = await meta(env, "pubkey");
    return pub ? json({ publicKey: pub }, 200, cors) : json({ error: "uninitialized" }, 404, cors);
  }

  // الإعداد لأول مرة: يحدد كلمة المرور ويولّد المفاتيح (مرة واحدة فقط)
  if (path === "/api/setup" && request.method === "POST") {
    if ((await meta(env, "initialized")) === "1") return json({ error: "already" }, 409);
    if (!body.password || body.password.length < 8) return json({ error: "كلمة المرور قصيرة (8 أحرف على الأقل)" }, 400);
    const kp = await L.generateKeypair();
    const pw = await L.hashPassword(body.password);
    await setMeta(env, "private_jwk", JSON.stringify(kp.privateJwk));
    await setMeta(env, "pubkey", kp.publicKeyB64url);
    await setMeta(env, "pw_salt", pw.salt);
    await setMeta(env, "pw_hash", pw.hash);
    await setMeta(env, "session_secret", L.randomId(32));
    await setMeta(env, "initialized", "1");
    return json({ ok: true, publicKey: kp.publicKeyB64url });
  }

  // تسجيل دخول المالك
  if (path === "/api/login" && request.method === "POST") {
    const salt = await meta(env, "pw_salt"), hash = await meta(env, "pw_hash");
    if (!salt || !(await L.verifyPassword(body.password || "", salt, hash)))
      return json({ error: "كلمة المرور غير صحيحة" }, 401);
    // التحقق بخطوتين (إن كان مفعّلاً)
    if ((await meta(env, "totp_enabled")) === "1") {
      const code = (body.code || "").toString().trim();
      if (!code) return json({ error: "أدخل رمز التحقق من تطبيق المصادقة", need2fa: true }, 401);
      if (!(await L.verifyTotp(await meta(env, "totp_secret"), code)))
        return json({ error: "رمز التحقق غير صحيح", need2fa: true }, 401);
    }
    return json({ token: await L.makeSession(await meta(env, "session_secret")) });
  }

  // فحص من التطبيق: هل الترخيص ما زال فعّالاً؟ (مفتاح الإيقاف)
  if (path === "/api/check" && request.method === "POST") {
    const lic = await env.DB.prepare("SELECT status,device FROM licenses WHERE id=?").bind(body.id || "").first();
    if (lic) {
      // أول فحص = لحظة التفعيل (التطبيق يفحص فور لصق الكود)
      const now = Date.now();
      await env.DB.prepare("UPDATE licenses SET last_seen=?, last_ip=?, checks=checks+1, activated_at=COALESCE(activated_at, ?) WHERE id=?")
        .bind(now, request.headers.get("cf-connecting-ip") || "", now, body.id).run();
    }
    const valid = !!lic && lic.status === "active" && (!body.device || lic.device === body.device);
    return json({ valid, revoked: !!lic && lic.status !== "active" }, 200, cors);
  }

  // تسجيل توكن الإشعارات من التطبيق
  if (path === "/api/push/register" && request.method === "POST") {
    const token = (body.token || "").toString().trim();
    if (!/^[0-9a-fA-F]{40,200}$/.test(token))
      return json({ error: "bad token" }, 400, cors);
    await env.DB.prepare(
      "INSERT INTO push_tokens(token,license_id,device,updated_at) VALUES(?,?,?,?) " +
      "ON CONFLICT(token) DO UPDATE SET license_id=excluded.license_id, device=excluded.device, updated_at=excluded.updated_at"
    ).bind(token, (body.id || "").toString(), (body.device || "").toString(), Date.now()).run();
    return json({ ok: true }, 200, cors);
  }

  // ما بعده يتطلب المالك
  if (!(await requireOwner(request, env))) return json({ error: "unauthorized" }, 401);

  // ---- التحقق بخطوتين: الحالة والإعداد والتفعيل والتعطيل ----
  if (path === "/api/2fa/status" && request.method === "GET") {
    return json({ enabled: (await meta(env, "totp_enabled")) === "1" });
  }
  if (path === "/api/2fa/setup" && request.method === "POST") {
    const secret = L.totpSecret();
    await setMeta(env, "totp_pending", secret);
    const label = encodeURIComponent("AECGPT:AboFahad");
    const otpauth = `otpauth://totp/${label}?secret=${secret}&issuer=AECGPT&algorithm=SHA1&digits=6&period=30`;
    return json({ secret, otpauth });
  }
  if (path === "/api/2fa/enable" && request.method === "POST") {
    const pending = await meta(env, "totp_pending");
    if (!pending) return json({ error: "ابدأ الإعداد أولاً" }, 400);
    if (!(await L.verifyTotp(pending, (body.code || "").toString())))
      return json({ error: "الرمز غير صحيح، تأكد من الوقت وجرّب مرة ثانية" }, 400);
    await setMeta(env, "totp_secret", pending);
    await setMeta(env, "totp_enabled", "1");
    await setMeta(env, "totp_pending", "");
    return json({ ok: true });
  }
  // ---- إشعارات APNs (خارج التطبيق) ----
  if (path === "/api/push/count" && request.method === "GET") {
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM push_tokens").first();
    return json({ devices: (row && row.n) || 0, configured: Push.pushConfigured(env) });
  }
  if (path === "/api/push/send" && request.method === "POST") {
    if (!Push.pushConfigured(env))
      return json({ error: "إعدادات APNs ناقصة في الخادم (المفتاح/المعرّفات)" }, 400);
    const title = (body.title || "AECGPT").toString().trim() || "AECGPT";
    const text = (body.body || "").toString().trim();
    if (!text) return json({ error: "اكتب نص الإشعار" }, 400);
    const { results } = await env.DB.prepare("SELECT token FROM push_tokens").all();
    const tokens = results.map((r) => r.token);
    if (!tokens.length) return json({ ok: true, sent: 0, failed: 0, devices: 0 });
    const r = await Push.sendToAll(tokens, { title, body: text }, env);
    // حذف التوكنات التي لم تعد صالحة
    for (const t of r.gone) {
      await env.DB.prepare("DELETE FROM push_tokens WHERE token=?").bind(t).run();
    }
    return json({ ok: true, sent: r.sent, failed: r.failed, removed: r.gone.length });
  }

  if (path === "/api/2fa/disable" && request.method === "POST") {
    if ((await meta(env, "totp_enabled")) !== "1") return json({ ok: true });
    if (!(await L.verifyTotp(await meta(env, "totp_secret"), (body.code || "").toString())))
      return json({ error: "الرمز غير صحيح" }, 400);
    await setMeta(env, "totp_enabled", "0");
    await setMeta(env, "totp_secret", "");
    return json({ ok: true });
  }

  // قائمة التراخيص + إحصائيات
  if (path === "/api/licenses" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id,name,device,watermark,status,issued_at,activated_at,last_seen,checks FROM licenses ORDER BY issued_at DESC"
    ).all();
    const active = results.filter((r) => r.status === "active").length;
    return json({
      licenses: results,
      stats: { total: results.length, active, revoked: results.length - active },
    });
  }

  // إصدار ترخيص جديد
  if (path === "/api/issue" && request.method === "POST") {
    const device = (body.device || "").trim().toUpperCase();
    const name = (body.name || "").trim();
    if (!/^AEC(-[A-Z2-9]{4}){4}$/.test(device)) return json({ error: "رقم جهاز غير صحيح" }, 400);
    const existing = await env.DB.prepare("SELECT id FROM licenses WHERE device=?").bind(device).first();
    if (existing) return json({ error: "هذا الجهاز له ترخيص بالفعل", id: existing.id }, 409);

    const id = L.randomId(9);
    const wmRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM licenses").first();
    const watermark = (wmRow.n || 0) + 1;
    const issuedAt = Date.now();
    const code = await L.issueCode({
      privateJwk: JSON.parse(await meta(env, "private_jwk")),
      id, device, name, watermark, issuedAt,
    });
    await env.DB.prepare(
      "INSERT INTO licenses(id,name,device,watermark,note,status,issued_at,last_seen,last_ip,checks) VALUES(?,?,?,?,?,?,?,?,?,?)"
    ).bind(id, name, device, watermark, "", "active", issuedAt, 0, "", 0).run();
    return json({ ok: true, code, id, watermark });
  }

  // إعادة إصدار الكود (نفس الترخيص)
  if (path === "/api/recode" && request.method === "POST") {
    const lic = await env.DB.prepare("SELECT * FROM licenses WHERE id=?").bind(body.id || "").first();
    if (!lic) return json({ error: "غير موجود" }, 404);
    const code = await L.issueCode({
      privateJwk: JSON.parse(await meta(env, "private_jwk")),
      id: lic.id, device: lic.device, name: lic.name, watermark: lic.watermark, issuedAt: lic.issued_at,
    });
    return json({ ok: true, code });
  }

  // إيقاف / تفعيل / حذف
  if (path === "/api/revoke" && request.method === "POST") {
    await env.DB.prepare("UPDATE licenses SET status='revoked' WHERE id=?").bind(body.id).run();
    return json({ ok: true });
  }
  if (path === "/api/enable" && request.method === "POST") {
    await env.DB.prepare("UPDATE licenses SET status='active' WHERE id=?").bind(body.id).run();
    return json({ ok: true });
  }
  if (path === "/api/license" && request.method === "DELETE") {
    await env.DB.prepare("DELETE FROM licenses WHERE id=?").bind(body.id).run();
    return json({ ok: true });
  }
  if (path === "/api/rename" && request.method === "POST") {
    await env.DB.prepare("UPDATE licenses SET name=? WHERE id=?")
      .bind((body.name || "").trim(), body.id).run();
    return json({ ok: true });
  }

  return json({ error: "not found" }, 404);
}
