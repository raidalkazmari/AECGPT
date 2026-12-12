// AECGPT — خادم التراخيص (Cloudflare Worker + D1)
// يخدم لوحة التحكم (ملفات public) و واجهة API على /api/*
import * as L from "./license.js";
import * as U from "./udid.js";
import * as I from "./install.js";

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
      if (path === "/udid" || path.startsWith("/udid/")) return await udid(request, env, url);
      if (path === "/install") return new Response(I.installPage(url.origin), { headers: { "content-type": "text/html; charset=utf-8" } });
      if (path === "/install/manifest.plist") return new Response(I.manifest(url.origin), { headers: { "content-type": "application/xml; charset=utf-8" } });
    } catch (e) {
      return json({ error: "server", detail: String(e && e.message || e) }, 500, cors);
    }

    // كل شيء آخر: ملفات لوحة التحكم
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

// ---- جمع UDID (عام — لا يتطلب المالك) ----
async function udid(request, env, url) {
  const origin = url.origin;
  const html = (body) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });

  if (url.pathname === "/udid") return html(U.udidPage(origin));

  if (url.pathname === "/udid/profile") {
    const name = url.searchParams.get("name") || "";
    return new Response(U.mobileconfig(origin, name), {
      headers: {
        "content-type": "application/x-apple-aspen-config; charset=utf-8",
        "content-disposition": 'attachment; filename="aecgpt-udid.mobileconfig"',
      },
    });
  }

  if (url.pathname === "/udid/collect" && request.method === "POST") {
    const name = url.searchParams.get("name") || "";
    const attrs = U.extractAttributes(await request.arrayBuffer());
    if (attrs) {
      await env.DB.prepare(
        "INSERT INTO devices(udid,name,product,version,created,used) VALUES(?,?,?,?,?,0) " +
        "ON CONFLICT(udid) DO UPDATE SET name=excluded.name, product=excluded.product, version=excluded.version"
      ).bind(attrs.udid, name, attrs.product, attrs.version, Date.now()).run();
    }
    return html(U.donePage(origin));
  }

  if (url.pathname === "/udid/done") return html(U.donePage(origin));
  return new Response("Not found", { status: 404 });
}

async function api(request, env, url) {
  const path = url.pathname;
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
    return json({ token: await L.makeSession(await meta(env, "session_secret")) });
  }

  // فحص من التطبيق: هل الترخيص ما زال فعّالاً؟ (مفتاح الإيقاف)
  if (path === "/api/check" && request.method === "POST") {
    const lic = await env.DB.prepare("SELECT status,device FROM licenses WHERE id=?").bind(body.id || "").first();
    if (lic) {
      await env.DB.prepare("UPDATE licenses SET last_seen=?, last_ip=?, checks=checks+1 WHERE id=?")
        .bind(Date.now(), request.headers.get("cf-connecting-ip") || "", body.id).run();
    }
    const valid = !!lic && lic.status === "active" && (!body.device || lic.device === body.device);
    return json({ valid, revoked: !!lic && lic.status !== "active" }, 200, cors);
  }

  // ما بعده يتطلب المالك
  if (!(await requireOwner(request, env))) return json({ error: "unauthorized" }, 401);

  // قائمة التراخيص + إحصائيات
  if (path === "/api/licenses" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id,name,device,watermark,note,status,issued_at,last_seen,checks FROM licenses ORDER BY issued_at DESC"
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
    ).bind(id, name, device, watermark, (body.note || "").trim(), "active", issuedAt, 0, "", 0).run();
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
    await env.DB.prepare("UPDATE licenses SET name=?, note=? WHERE id=?")
      .bind((body.name || "").trim(), (body.note || "").trim(), body.id).run();
    return json({ ok: true });
  }

  // أجهزة UDID المجمّعة
  if (path === "/api/devices" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT udid,name,product,version,created,used FROM devices ORDER BY created DESC"
    ).all();
    return json({ devices: results });
  }
  if (path === "/api/device-used" && request.method === "POST") {
    await env.DB.prepare("UPDATE devices SET used=? WHERE udid=?").bind(body.used ? 1 : 0, body.udid).run();
    return json({ ok: true });
  }
  if (path === "/api/device" && request.method === "DELETE") {
    await env.DB.prepare("DELETE FROM devices WHERE udid=?").bind(body.udid).run();
    return json({ ok: true });
  }

  return json({ error: "not found" }, 404);
}
