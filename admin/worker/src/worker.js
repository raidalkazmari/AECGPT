// AboFahad — خادم التراخيص (Cloudflare Worker + D1)
// يخدم لوحة التحكم (ملفات public) و واجهة API على /api/*
import * as L from "./license.js";
import * as Push from "./push.js";
import * as F from "./features.js";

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
      // التفاصيل التقنية تنكتب في سجل Cloudflare فقط، وما تطلع للزائر
      console.error(e && e.stack || e);
      return json({ error: "خطأ في الخادم" }, 500, cors);
    }

    // لوحة التحكم على /admin (الصفحة الرئيسية / صارت صفحة التعريف)
    if (env.ASSETS && (path === "/admin" || path === "/admin/"))
      return secure(await env.ASSETS.fetch(new Request(new URL("/admin.html", url), request)), true);

    // كل شيء آخر: ملفات الموقع
    if (env.ASSETS) return secure(await env.ASSETS.fetch(request), path.startsWith("/admin"));
    return new Response("Not found", { status: 404 });
  },

  // مهام دورية (كل ١٠ دقايق): انتهاء المدة، القواعد، طابور الهدوء، مزامنة TestFlight
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      try { await ensureSchema(env); await F.scheduled(env, helpers()); }
      catch (e) { console.error("cron", e && e.stack || e); }
    })());
  },
};

// حمايات المتصفح: ما تنفتح الصفحات داخل مواقع ثانية، واللوحة ما تنحفظ في الذاكرة المؤقتة
function secure(res, admin) {
  const r = new Response(res.body, res);
  const h = r.headers;
  h.set("x-frame-options", "DENY");
  h.set("content-security-policy", "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'");
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "strict-origin-when-cross-origin");
  h.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  h.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=()");
  if (admin) { h.set("cache-control", "no-store"); h.set("x-robots-tag", "noindex, nofollow"); }
  return r;
}

// أدوات الخادم اللي تحتاجها الميزات الإضافية
function helpers() {
  return { meta, setMeta, audit, licName, tokensFor, silentRecheck, dropTokens, countEvents, addEvent };
}

// ---- تخزين الإعدادات (جدول meta) ----
async function meta(env, key) {
  const row = await env.DB.prepare("SELECT value FROM meta WHERE key=?").bind(key).first();
  return row ? row.value : null;
}
async function setMeta(env, key, value) {
  await env.DB.prepare("INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(key, value).run();
}

// إرسال إشعار لكل أجهزة صديق واحد، مع تنظيف التوكنات التالفة
// نطابق بالمعرّف أو بالجهاز (احتياطًا لو سُجّل التوكن قبل أن يُعرف المعرّف)
async function sendToLicense(env, licenseId, payload) {
  const id = (licenseId || "").toString();
  const lic = await env.DB.prepare("SELECT device FROM licenses WHERE id=?").bind(id).first();
  const device = (lic && lic.device) || "";
  const { results } = await env.DB.prepare(
    "SELECT DISTINCT token FROM push_tokens WHERE license_id=? OR (device<>'' AND device=?)"
  ).bind(id, device).all();
  const tokens = results.map((r) => r.token);
  if (!tokens.length) return { sent: 0, failed: 0, devices: 0 };
  // يحترم أوقات الهدوء (ينتظر في الطابور)
  return F.deliver(env, meta, tokens, payload);
}

// توكنات أجهزة صديق واحد (نجمعها قبل الحذف لأننا نحتاج رقم جهازه)
async function tokensFor(env, licenseId) {
  const id = (licenseId || "").toString();
  const lic = await env.DB.prepare("SELECT device FROM licenses WHERE id=?").bind(id).first();
  const device = (lic && lic.device) || "";
  const { results } = await env.DB.prepare(
    "SELECT DISTINCT token FROM push_tokens WHERE license_id=? OR (device<>'' AND device=?)"
  ).bind(id, device).all();
  return results.map((r) => r.token);
}

// إشعار صامت: التطبيق يفحص حالته فورًا (إيقاف/تفعيل/حذف/رفض)
async function silentRecheck(env, tokens) {
  if (!tokens.length || !Push.pushConfigured(env)) return;
  try {
    const r = await Push.sendSilent(tokens, env);
    for (const t of r.gone) await env.DB.prepare("DELETE FROM push_tokens WHERE token=?").bind(t).run();
  } catch (e) { console.error("silent push", e); }
}

// توكن مربوط بحساب موجود (بالمعرّف أو برقم الجهاز)
const LINKED = "EXISTS (SELECT 1 FROM licenses l WHERE l.id=t.license_id OR (t.device<>'' AND l.device=t.device))";
const LINKED_ACTIVE = "EXISTS (SELECT 1 FROM licenses l WHERE l.status='active' AND l.deleted_at IS NULL AND (l.id=t.license_id OR (t.device<>'' AND l.device=t.device)))";

// تنظيف التوكنات: اللي ما لها حساب، والقديمة لنفس الجهاز (نخلي الأحدث فقط)
async function cleanTokens(env) {
  await env.DB.prepare(`DELETE FROM push_tokens AS t WHERE NOT ${LINKED}`).run();
  await env.DB.prepare(
    "DELETE FROM push_tokens WHERE device<>'' AND updated_at < (SELECT MAX(p.updated_at) FROM push_tokens p WHERE p.device=push_tokens.device)"
  ).run();
}
async function dropTokens(env, tokens) {
  for (const t of tokens) await env.DB.prepare("DELETE FROM push_tokens WHERE token=?").bind(t).run();
}

// مقارنة إصدارين مثل 1.0.12 و 1.0.9 (الفاضي = أقدم شي)
function cmpVersion(a, b) {
  const pa = (a || "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = (b || "").split(".").map((n) => parseInt(n, 10) || 0);
  if (!a) return b ? -1 : 0;
  if (!b) return 1;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

// جهاز المالك تحدّث لإصدار جديد → تنبيه التحديث للمفعّلين اللي إصدارهم أقدم (مرة وحدة لكل إصدار)
async function announceUpdate(env, ownerId, version) {
  if (!version) return;
  const last = await meta(env, "announced_version");
  if (last && cmpVersion(version, last) <= 0) return;
  await setMeta(env, "announced_version", version);
  // أول مرة بعد التشغيل: نسجّل الإصدار الحالي بس، بدون إرسال
  if (!last || !Push.pushConfigured(env)) return;
  const { results } = await env.DB.prepare("SELECT id,version FROM licenses WHERE status='active' AND deleted_at IS NULL AND id<>?")
    .bind(ownerId).all();
  const targets = results.filter((l) => cmpVersion(l.version, version) < 0);
  let tokens = [];
  for (const l of targets) tokens = tokens.concat(await tokensFor(env, l.id));
  tokens = [...new Set(tokens)];
  if (tokens.length) {
    const r = await Push.sendToAll(tokens, { title: "AboFahad", body: "يرجى تحديث التطبيق من TestFlight" }, env);
    await dropTokens(env, r.gone);
  }
  await audit(env, "update", version);
}

// ---- سجل العمليات ----
async function audit(env, action, name) {
  await env.DB.prepare("INSERT INTO audit_log(ts,action,name) VALUES(?,?,?)")
    .bind(Date.now(), action, (name || "").toString().slice(0, 40)).run();
}
async function licName(env, id) {
  const r = await env.DB.prepare("SELECT name FROM licenses WHERE id=?").bind((id || "").toString()).first();
  return r ? r.name : "";
}

// ---- حدود المحاولات (حسب الشبكة) ----
const ipOf = (request) => request.headers.get("cf-connecting-ip") || "";
async function countEvents(env, key, windowMs) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM rate_events WHERE key=? AND ts>?")
    .bind(key, Date.now() - windowMs).first();
  return (row && row.n) || 0;
}
async function addEvent(env, key) {
  await env.DB.prepare("INSERT INTO rate_events(key,ts) VALUES(?,?)").bind(key, Date.now()).run();
  // تنظيف القديم (أقدم من يوم)
  await env.DB.prepare("DELETE FROM rate_events WHERE ts<?").bind(Date.now() - 86400000).run();
}
const LOGIN_MAX = 5, LOGIN_WINDOW = 15 * 60 * 1000;
const REQUEST_MAX = 3, REQUEST_WINDOW = 60 * 60 * 1000;

// إشعار الترحيب عند التفعيل — إشعار واحد، مرة واحدة فقط لكل حساب
async function sendWelcome(env, lic) {
  if (!Push.pushConfigured(env) || !lic || lic.welcomed) return 0;
  const name = (lic.name || "").trim();
  const msgs = [
    { title: "مرحبا " + name, body: "تم تفعيل حسابك .. سجّل حسابك في ChatGPT داخل AboFahad." },
  ];
  let sent = 0;
  for (const m of msgs) {
    const r = await sendToLicense(env, lic.id, m);
    sent += r.sent;
  }
  if (sent > 0) {
    await env.DB.prepare("UPDATE licenses SET welcomed=1 WHERE id=?").bind(lic.id).run();
  }
  return sent;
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
let extraReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  const { results } = await env.DB.prepare("PRAGMA table_info(licenses)").all();
  if (!results.some((c) => c.name === "activated_at")) {
    await env.DB.prepare("ALTER TABLE licenses ADD COLUMN activated_at INTEGER").run();
    // التراخيص اللي سبق وفحصت: أقرب تقدير لوقت تفعيلها هو وقت إصدارها
    await env.DB.prepare("UPDATE licenses SET activated_at=issued_at WHERE checks>0 AND activated_at IS NULL").run();
  }
  // الإصدار المثبّت عند كل صديق (يصل مع كل فحص)
  if (!results.some((c) => c.name === "version")) {
    await env.DB.prepare("ALTER TABLE licenses ADD COLUMN version TEXT").run();
  }
  // هل أُرسل إشعار الترحيب؟ (نضمن إرساله مرة واحدة فقط)
  if (!results.some((c) => c.name === "welcomed")) {
    await env.DB.prepare("ALTER TABLE licenses ADD COLUMN welcomed INTEGER DEFAULT 0").run();
  }
  // جدول توكنات الإشعارات (APNs)
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS push_tokens (token TEXT PRIMARY KEY, license_id TEXT, device TEXT, updated_at INTEGER)"
  ).run();
  // سجل العمليات + أحداث حدود المحاولات
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, action TEXT, name TEXT)"
  ).run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS rate_events (key TEXT, ts INTEGER)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS rate_events_key ON rate_events(key, ts)").run();
  schemaReady = true;
}

async function api(request, env, url) {
  const path = url.pathname;
  await ensureSchema(env);
  if (!extraReady) { await F.ensureExtraSchema(env); extraReady = true; }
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
    // ٥ محاولات غلط من نفس الشبكة = قفل ربع ساعة
    const failKey = "login:" + ipOf(request);
    if ((await countEvents(env, failKey, LOGIN_WINDOW)) >= LOGIN_MAX)
      return json({ error: "محاولات كثيرة، جرّب بعد ربع ساعة", locked: true }, 429);
    const salt = await meta(env, "pw_salt"), hash = await meta(env, "pw_hash");
    if (!salt || !(await L.verifyPassword(body.password || "", salt, hash))) {
      await addEvent(env, failKey);
      return json({ error: "كلمة المرور غير صحيحة" }, 401);
    }
    // التحقق بخطوتين (إن كان مفعّلاً)
    if ((await meta(env, "totp_enabled")) === "1") {
      const code = (body.code || "").toString().trim();
      if (!code) return json({ error: "أدخل رمز التحقق من تطبيق المصادقة", need2fa: true }, 401);
      if (!(await L.verifyTotp(await meta(env, "totp_secret"), code))) {
        await addEvent(env, failKey);
        return json({ error: "رمز التحقق غير صحيح", need2fa: true }, 401);
      }
    }
    return json({ token: await L.makeSession(await meta(env, "session_secret")) });
  }

  // طلب تفعيل من الصديق: يكتب اسمه فقط، وصاحب التطبيق يوافق من اللوحة (بدون أكواد)
  if (path === "/api/request" && request.method === "POST") {
    const device = (body.device || "").toString().trim().toUpperCase();
    const email = (body.email || "").toString().trim().toLowerCase().slice(0, 120);
    // النسخ الجديدة ترسل الإيميل بدل الاسم: الاسم يجي من طلب الدعوة
    const name = ((body.name || "").toString().trim() || (email ? email.split("@")[0] : "")).slice(0, 40);
    const version = (body.version || "").toString().trim().slice(0, 20);
    const consent = body.consent === true ? Date.now() : null;
    if (!/^ABF(-[A-Z2-9]{4}){4}$/.test(device)) return json({ error: "bad device" }, 400, cors);
    const now = Date.now();
    // سجل محذوف مؤقتاً لنفس الجهاز: نشيله نهائياً قبل الطلب الجديد
    await env.DB.prepare("DELETE FROM licenses WHERE device=? AND deleted_at IS NOT NULL").bind(device).run();
    const existing = await env.DB.prepare("SELECT id,status FROM licenses WHERE device=?").bind(device).first();
    if (existing) {
      // طلب موجود: نحدّث الاسم والإصدار فقط، وما نغيّر حالته
      await env.DB.prepare("UPDATE licenses SET name=COALESCE(NULLIF(?,''),name), version=COALESCE(NULLIF(?,''),version), consent_at=COALESCE(consent_at, ?) WHERE id=?")
        .bind(name, version, consent, existing.id).run();
      let st = existing.status;
      if (st === "pending") {
        const m = email ? await F.matchInvite(env, helpers(), existing.id, email) : await F.matchDevice(env, helpers(), existing.id, device);
        if (m && m.activated) st = "active";
      }
      return json({ ok: true, id: existing.id, status: st, code: await F.userCode(env, existing.id) }, 200, cors);
    }
    // ٣ طلبات جديدة بالساعة من نفس الشبكة كحد أقصى
    const reqKey = "request:" + ipOf(request);
    if ((await countEvents(env, reqKey, REQUEST_WINDOW)) >= REQUEST_MAX)
      return json({ error: "طلبات كثيرة، جرّب بعد ساعة" }, 429, cors);
    await addEvent(env, reqKey);
    const id = L.randomId(9);
    const wmRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM licenses").first();
    const watermark = (wmRow.n || 0) + 1;
    await env.DB.prepare(
      "INSERT INTO licenses(id,name,device,watermark,note,status,issued_at,last_seen,last_ip,checks,version,consent_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)"
    ).bind(id, name, device, watermark, "", "pending", now, now, request.headers.get("cf-connecting-ip") || "", 0, version, consent).run();
    const code = await F.userCode(env, id);
    // النسخ القديمة: إيميل لدعوة وافقت عليها ← تفعيل تلقائي
    // النسخ الجديدة بدون إيميل: نربطه بالدعوة اللي وافقت عليها وما انربطت (TestFlight هو الحماية)
    const m = email ? await F.matchInvite(env, helpers(), id, email) : await F.matchDevice(env, helpers(), id, device);
    // إشعار المالك (على جهازه المحدّد في اللوحة)
    const notifyId = await meta(env, "notify_license");
    if (notifyId && Push.pushConfigured(env)) {
      const who = (m && m.name) || name || "شخص";
      await sendToLicense(env, notifyId, m && m.activated
        ? { title: "انضم مستخدم", body: `انضم ${who} ${code}` }
        : { title: "طلب تفعيل جديد", body: `يوجد طلب تفعيل من ${who} بانتظار الموافقة` });
    }
    const finalName = (await env.DB.prepare("SELECT name FROM licenses WHERE id=?").bind(id).first() || {}).name || name;
    // ما نرجّع الاسم هنا: التطبيق ياخذه من /api/check بعد التفعيل
    void finalName;
    return json({ ok: true, id, status: m && m.activated ? "active" : "pending", code }, 200, cors);
  }

  // فحص من التطبيق: ما حالة الحساب الآن؟ (مفتاح الإيقاف + التفعيل التلقائي بعد الموافقة)
  if (path === "/api/check" && request.method === "POST") {
    const device = (body.device || "").toString().trim().toUpperCase();
    const version = (body.version || "").toString().trim().slice(0, 20);
    // نبحث بالجهاز (الهوية الثابتة) ونقبل المعرّف للتوافق مع النسخ القديمة
    const lic = device
      ? await env.DB.prepare("SELECT id,status,name,email,issued_at FROM licenses WHERE device=? AND deleted_at IS NULL").bind(device).first()
      : await env.DB.prepare("SELECT id,status,name,email,issued_at FROM licenses WHERE id=? AND deleted_at IS NULL").bind(body.id || "").first();
    // جوال جديد بانتظار التفعيل وما انربط بدعوة: نعيد محاولة الربط كل دقيقة لمدة ساعة (Apple تتأخر في تحديث «ثبّت»)
    if (lic && lic.status === "pending" && !lic.email && Date.now() - (lic.issued_at || 0) < 60 * 60 * 1000) {
      const key = "rematch:" + lic.id;
      if ((await countEvents(env, key, 60 * 1000)) < 1) {
        await addEvent(env, key);
        try {
          const m = await F.matchDevice(env, helpers(), lic.id, device);
          if (m && m.linked) {
            const fresh = await env.DB.prepare("SELECT status,name FROM licenses WHERE id=?").bind(lic.id).first();
            if (fresh) { lic.status = fresh.status; lic.name = fresh.name; }
            const notifyId = await meta(env, "notify_license");
            if (notifyId && Push.pushConfigured(env))
              await sendToLicense(env, notifyId, m.activated ? { title: "انضم مستخدم", body: `انضم ${m.name || "مستخدم"}` } : { title: "طلب تفعيل", body: `${m.name || "مستخدم"} بانتظار الموافقة` });
          }
        } catch (e) { console.error("rematch", e); }
      }
    }
    if (lic) {
      const now = Date.now();
      const actAt = lic.status === "active" ? now : null; // التفعيل الحقيقي = أول مرة يصير فيها active
      await env.DB.prepare(
        "UPDATE licenses SET last_seen=?, last_ip=?, checks=checks+1, version=COALESCE(NULLIF(?,''),version), activated_at=COALESCE(activated_at, ?) WHERE id=?"
      ).bind(now, request.headers.get("cf-connecting-ip") || "", version, actAt, lic.id).run();
    }
    // جهاز المالك (جهاز الإشعارات) على إصدار جديد؟ نرسل تنبيه التحديث للباقين
    if (lic && lic.status === "active" && version && lic.id === (await meta(env, "notify_license"))) {
      try { await announceUpdate(env, lic.id, version); } catch (e) { console.error("announce", e); }
    }
    // إضافات: معلومات الجهاز، انتهاء المدة، أقل إصدار، ما الجديد، أوامر الدعم
    let extra = {};
    try { extra = await F.onCheck(env, meta, lic, body); } catch (e) { console.error("onCheck", e); }
    // الحالة: active (مفعّل) / pending (بانتظار الموافقة) / revoked (موقوف مؤقتاً) / none (محذوف/مرفوض)
    const status = lic ? lic.status : "none";
    return json({
      status,
      valid: status === "active",
      revoked: status === "revoked",
      id: lic ? lic.id : "",
      name: lic && lic.status === "active" ? (lic.name || "") : "",
      ...extra,
    }, 200, cors);
  }

  // طلب دعوة من الموقع
  if (path === "/api/invite-request" && request.method === "POST") {
    return F.inviteRequest(env, helpers(), request, body);
  }
  // حالة طلب الدعوة للموقع: بالمعرّف العشوائي فقط، بدون الإيميل
  if (path === "/api/invite-status" && request.method === "GET") {
    const id = (url.searchParams.get("id") || "").slice(0, 40);
    const r = id ? await env.DB.prepare("SELECT status FROM invite_requests WHERE id=?").bind(id).first() : null;
    return json({ status: r ? r.status : "none" });
  }
  // هل فيه Face ID مسجّل؟ (صفحة الدخول)
  if (path === "/api/passkey/available" && request.method === "GET") {
    return F.passkeyAvailable(env);
  }

  // بلاغ عطل من التطبيق (مركز الأعطال)
  if (path === "/api/report" && request.method === "POST") {
    const r = await F.onReport(env, body);
    return new Response(r.body, { status: r.status, headers: { ...Object.fromEntries(r.headers), ...cors } });
  }

  // دخول المالك بـ Face ID (Passkey)
  if (path.startsWith("/api/passkey/login/") && request.method === "POST") {
    const failKey = "login:" + ipOf(request);
    if ((await countEvents(env, failKey, LOGIN_WINDOW)) >= LOGIN_MAX)
      return json({ error: "محاولات كثيرة، جرّب بعد ربع ساعة", locked: true }, 429);
    const r = await F.passkeyPublic(env, helpers(), path, body, request);
    if (r) {
      if (r.status === 401) await addEvent(env, failKey);
      return r;
    }
  }

  // تسجيل توكن الإشعارات من التطبيق
  if (path === "/api/push/register" && request.method === "POST") {
    const token = (body.token || "").toString().trim();
    if (!/^[0-9a-fA-F]{40,200}$/.test(token))
      return json({ error: "bad token" }, 400, cors);
    const rdev = (body.device || "").toString().trim().toUpperCase();
    // الحساب ياخذه الخادم من الجهاز نفسه، ما يصدّق المعرّف اللي يرسله الجوال
    const own = rdev ? await env.DB.prepare("SELECT id FROM licenses WHERE device=? AND deleted_at IS NULL").bind(rdev).first() : null;
    const rid = own ? own.id : "";
    await env.DB.prepare(
      "INSERT INTO push_tokens(token,license_id,device,updated_at) VALUES(?,?,?,?) " +
      "ON CONFLICT(token) DO UPDATE SET license_id=excluded.license_id, device=excluded.device, updated_at=excluded.updated_at"
    ).bind(token, rid, rdev, Date.now()).run();
    // جهاز واحد = توكن واحد: نحذف توكناته القديمة (بعد إعادة التثبيت يجي توكن جديد)
    if (rdev) await env.DB.prepare("DELETE FROM push_tokens WHERE device=? AND token<>?").bind(rdev, token).run();
    // لو كان الحساب مفعّلًا ولم يصله الترحيب (التوكن تأخّر عن الموافقة) — أرسله الآن
    const lic = own ? await env.DB.prepare("SELECT id,name,status,welcomed FROM licenses WHERE id=?").bind(own.id).first() : null;
    if (lic && lic.status === "active" && !lic.welcomed) {
      await sendWelcome(env, lic);
    }
    return json({ ok: true }, 200, cors);
  }

  // ما بعده يتطلب المالك
  if (!(await requireOwner(request, env))) return json({ error: "unauthorized" }, 401);
  // المحذوف مؤقتاً اللي خلص وقت تراجعه ينحذف نهائياً
  try { await F.purgeDeleted(env, helpers()); } catch (e) { console.error("purge", e); }

  // ---- التحقق بخطوتين: الحالة والإعداد والتفعيل والتعطيل ----
  if (path === "/api/2fa/status" && request.method === "GET") {
    return json({ enabled: (await meta(env, "totp_enabled")) === "1" });
  }
  if (path === "/api/2fa/setup" && request.method === "POST") {
    const secret = L.totpSecret();
    await setMeta(env, "totp_pending", secret);
    const label = encodeURIComponent("AboFahad:Admin");
    const otpauth = `otpauth://totp/${label}?secret=${secret}&issuer=AboFahad&algorithm=SHA1&digits=6&period=30`;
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
    await audit(env, "2fa_on", "");
    return json({ ok: true });
  }
  // ---- إشعارات APNs (خارج التطبيق) ----
  if (path === "/api/push/count" && request.method === "GET") {
    await cleanTokens(env);
    // الأجهزة = أجهزة الحسابات المفعّلة فقط
    const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM push_tokens AS t WHERE ${LINKED_ACTIVE}`).first();
    return json({ devices: (row && row.n) || 0, configured: Push.pushConfigured(env) });
  }
  // إشعار للجميع — العنوان ثابت AboFahad دائمًا (نتجاهل أي عنوان من الواجهة)
  if (path === "/api/push/send" && request.method === "POST") {
    if (!Push.pushConfigured(env))
      return json({ error: "إعدادات APNs ناقصة في الخادم (المفتاح/المعرّفات)" }, 400);
    const text = (body.body || "").toString().trim();
    if (!text) return json({ error: "اكتب نص الإشعار" }, 400);
    // للجميع = الحسابات المفعّلة فقط (المحذوف والموقوف ما يوصله)
    const { results } = await env.DB.prepare(`SELECT token FROM push_tokens AS t WHERE ${LINKED_ACTIVE}`).all();
    const tokens = results.map((r) => r.token);
    if (!tokens.length) return json({ ok: true, sent: 0, failed: 0, devices: 0 });
    const r = await F.deliver(env, meta, tokens, { title: "AboFahad", body: text });
    await audit(env, "push_all", String(r.sent || 0));
    return json({ ok: true, sent: r.sent, failed: r.failed, queued: r.queued });
  }

  // إشعار لصديق واحد (ذكّره بالتحديث) — العنوان ثابت AboFahad
  if (path === "/api/push/one" && request.method === "POST") {
    if (!Push.pushConfigured(env))
      return json({ error: "إعدادات APNs ناقصة في الخادم (المفتاح/المعرّفات)" }, 400);
    const text = (body.body || "").toString().trim() || "يرجى تحديث التطبيق من TestFlight";
    const r = await sendToLicense(env, body.id, { title: "AboFahad", body: text });
    await audit(env, "push_one", await licName(env, body.id));
    return json({ ok: true, sent: r.sent, failed: r.failed, devices: r.devices });
  }

  if (path === "/api/2fa/disable" && request.method === "POST") {
    if ((await meta(env, "totp_enabled")) !== "1") return json({ ok: true });
    if (!(await L.verifyTotp(await meta(env, "totp_secret"), (body.code || "").toString())))
      return json({ error: "الرمز غير صحيح" }, 400);
    await setMeta(env, "totp_enabled", "0");
    await setMeta(env, "totp_secret", "");
    await audit(env, "2fa_off", "");
    return json({ ok: true });
  }

  // قائمة التراخيص + إحصائيات
  if (path === "/api/licenses" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id,name,device,watermark,status,issued_at,activated_at,last_seen,checks,version,expires_at,expired,group_id,info,health,email,seq,consent_at FROM licenses WHERE deleted_at IS NULL ORDER BY issued_at DESC"
    ).all();
    for (const r of results) {
      r.code = F.codeOf(r.seq);
      r.invited = r.email ? !!(await env.DB.prepare("SELECT 1 AS x FROM invite_requests WHERE email=? AND status='approved'").bind(r.email).first()) : false;
      // الموافقة على الخصوصية والشروط: من طلب الدعوة في الموقع، أو من التطبيق
      const cs = await env.DB.prepare("SELECT consent_at,policy_ver FROM invite_requests WHERE consent_at IS NOT NULL AND (license_id=? OR (email<>'' AND email=?)) ORDER BY consent_at DESC LIMIT 1").bind(r.id, r.email || "").first();
      r.consent = cs ? { site: cs.consent_at, ver: cs.policy_ver } : null;
      if (r.consent_at) r.consent = { ...(r.consent || {}), app: r.consent_at };
      r.info = r.info ? JSON.parse(r.info) : null;
      r.issues = F.healthIssues({ ...r, health: r.health });
      r.health = r.health ? JSON.parse(r.health) : null;
    }
    const pending = results.filter((r) => r.status === "pending").length;
    const active = results.filter((r) => r.status === "active").length;
    const revoked = results.filter((r) => r.status === "revoked").length;
    return json({
      licenses: results,
      stats: { total: results.length, active, revoked, pending },
      pushConfigured: Push.pushConfigured(env),
      notifyLicense: await meta(env, "notify_license"),
      log: (await env.DB.prepare("SELECT ts,action,name FROM audit_log ORDER BY id DESC LIMIT 6").all()).results,
    });
  }

  // سجل العمليات كامل (آخر ٢٠٠)
  if (path === "/api/log" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT ts,action,name FROM audit_log ORDER BY id DESC LIMIT 200").all();
    return json({ log: results });
  }

  // مسح السجل: يمسح كل العمليات ويبقي سطر واحد يوثّق المسح
  if (path === "/api/log" && request.method === "DELETE") {
    if (!(await F.requireConfirm(env, helpers(), request))) return json({ error: "تأكيد Face ID مطلوب", needConfirm: true }, 403);
    const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log").first() || {}).n || 0;
    await env.DB.prepare("DELETE FROM audit_log").run();
    await audit(env, "log_clear", String(n));
    return json({ ok: true, cleared: n });
  }

  // خروج من كل الأجهزة: سر جلسات جديد، ويرجع جلسة لهذا الجهاز
  if (path === "/api/logout-all" && request.method === "POST") {
    if (!(await F.requireConfirm(env, helpers(), request))) return json({ error: "تأكيد Face ID مطلوب", needConfirm: true }, 403);
    const secret = L.randomId(32);
    await setMeta(env, "session_secret", secret);
    await audit(env, "logout_all", "");
    return json({ ok: true, token: await L.makeSession(secret) });
  }

  // تغيير كلمة المرور: يطلّع كل الأجهزة (سر جلسات جديد) ويرجع جلسة جديدة لهذا الجهاز
  if (path === "/api/password" && request.method === "POST") {
    if (!(await F.requireConfirm(env, helpers(), request))) return json({ error: "تأكيد Face ID مطلوب", needConfirm: true }, 403);
    const salt = await meta(env, "pw_salt"), hash = await meta(env, "pw_hash");
    if (!(await L.verifyPassword((body.current || "").toString(), salt, hash)))
      return json({ error: "كلمة المرور الحالية غير صحيحة" }, 400);
    if ((await meta(env, "totp_enabled")) === "1" &&
        !(await L.verifyTotp(await meta(env, "totp_secret"), (body.code || "").toString().trim())))
      return json({ error: "رمز التحقق غير صحيح" }, 400);
    const next = (body.next || "").toString();
    if (next.length < 8) return json({ error: "كلمة المرور قصيرة (8 أحرف على الأقل)" }, 400);
    const pw = await L.hashPassword(next);
    await setMeta(env, "pw_salt", pw.salt);
    await setMeta(env, "pw_hash", pw.hash);
    const secret = L.randomId(32);
    await setMeta(env, "session_secret", secret);
    await audit(env, "password", "");
    return json({ ok: true, token: await L.makeSession(secret) });
  }

  // إصدار ترخيص جديد
  if (path === "/api/issue" && request.method === "POST") {
    const device = (body.device || "").trim().toUpperCase();
    const name = (body.name || "").trim();
    if (!/^ABF(-[A-Z2-9]{4}){4}$/.test(device)) return json({ error: "رقم جهاز غير صحيح" }, 400);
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

  // تحديد الجهاز الذي يصله إشعار "طلب تفعيل جديد" (جهاز المالك)
  if (path === "/api/notify-target" && request.method === "POST") {
    await setMeta(env, "notify_license", (body.id || "").toString());
    return json({ ok: true, id: (body.id || "").toString() });
  }

  // موافقة على طلب تفعيل: تفعيل الحساب + إرسال إشعار الترحيب
  if (path === "/api/approve" && request.method === "POST") {
    const lic = await env.DB.prepare("SELECT id,name,status,device FROM licenses WHERE id=?").bind(body.id || "").first();
    if (!lic) return json({ error: "غير موجود" }, 404);
    const now = Date.now();
    if (lic.device) await env.DB.prepare("DELETE FROM blocked_devices WHERE device=?").bind(lic.device).run();
    // المدة: أيام (0 أو فاضي = دائم)
    const days = Math.max(0, parseInt(body.days, 10) || 0);
    await env.DB.prepare("UPDATE licenses SET status='active', expired=0, warned_at=NULL, activated_at=COALESCE(activated_at, ?), expires_at=? WHERE id=?")
      .bind(now, days ? now + days * 86400000 : null, lic.id).run();
    if (body.group_id) await env.DB.prepare("UPDATE licenses SET group_id=? WHERE id=?").bind(String(body.group_id), lic.id).run();
    // إشعار الترحيب (إن وُجد توكن الآن)، وإلا يُرسل تلقائيًا أول ما يسجّل الجهاز توكنه
    const pushed = await sendWelcome(env, { id: lic.id, name: lic.name, welcomed: 0 });
    await audit(env, "approve", lic.name);
    await silentRecheck(env, await tokensFor(env, lic.id));
    return json({ ok: true, pushed });
  }

  // رفض طلب تفعيل: حذف السجل (يقدر يرسل طلب جديد من نفس الجهاز)
  if (path === "/api/reject" && request.method === "POST") {
    // حذف مؤقت ٢٠ ثانية (زر التراجع)، بعدها يُحذف نهائياً
    const name = await licName(env, body.id), tokens = await tokensFor(env, body.id);
    await env.DB.prepare("UPDATE licenses SET deleted_at=? WHERE id=?").bind(Date.now(), body.id || "").run();
    await audit(env, "reject", name);
    await silentRecheck(env, tokens);
    return json({ ok: true, undo: true });
  }

  // إيقاف / تفعيل / حذف
  if (path === "/api/revoke" && request.method === "POST") {
    await env.DB.prepare("UPDATE licenses SET status='revoked' WHERE id=?").bind(body.id).run();
    await audit(env, "revoke", await licName(env, body.id));
    await F.tfFollow(env, meta, body.id, true);
    await silentRecheck(env, await tokensFor(env, body.id));
    return json({ ok: true });
  }
  if (path === "/api/enable" && request.method === "POST") {
    await env.DB.prepare("UPDATE licenses SET status='active' WHERE id=?").bind(body.id).run();
    await audit(env, "enable", await licName(env, body.id));
    await F.tfFollow(env, meta, body.id, false);
    await silentRecheck(env, await tokensFor(env, body.id));
    return json({ ok: true });
  }
  if (path === "/api/license" && request.method === "DELETE") {
    // Face ID قبل الحذف (إذا مسجّل)
    if (!(await F.requireConfirm(env, helpers(), request))) return json({ error: "تأكيد Face ID مطلوب", needConfirm: true }, 403);
    const name = await licName(env, body.id), tokens = await tokensFor(env, body.id);
    await env.DB.prepare("UPDATE licenses SET deleted_at=? WHERE id=?").bind(Date.now(), body.id).run();
    await audit(env, "delete", name);
    await silentRecheck(env, tokens);
    return json({ ok: true, undo: true });
  }
  if (path === "/api/rename" && request.method === "POST") {
    await env.DB.prepare("UPDATE licenses SET name=? WHERE id=?")
      .bind((body.name || "").trim(), body.id).run();
    return json({ ok: true });
  }

  // الميزات الإضافية (المجموعات، القواعد، الإعدادات، النسخ الاحتياطي، TestFlight…)
  const extra = await F.ownerApi(env, helpers(), request, url, body);
  if (extra) return extra;
  const inv = await F.ownerInvites(env, helpers(), request, url, body);
  if (inv) return inv;

  return json({ error: "not found" }, 404);
}
