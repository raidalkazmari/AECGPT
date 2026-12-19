// AboFahad — ميزات اللوحة الإضافية
// مدة التفعيل، المجموعات، أوقات الهدوء، القواعد التلقائية، التراجع، النسخة الاحتياطية،
// إجبار التحديث و«ما الجديد»، معلومات الجهاز والأعطال، الدعم عن بعد، نقل الحساب،
// ربط TestFlight و Codemagic، المساعد الذكي، و Passkey (Face ID).
import * as Push from "./push.js";
import * as L from "./license.js";
import * as WA from "./webauthn.js";

const DAY = 86400000;
const RIYADH_OFFSET = 3 * 3600000; // توقيت الرياض ثابت +3

export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extra },
  });

// ---------------------------------------------------------------- القاعدة
export async function ensureExtraSchema(env) {
  const { results } = await env.DB.prepare("PRAGMA table_info(licenses)").all();
  const has = (n) => results.some((c) => c.name === n);
  const add = async (col, type) => { if (!has(col)) await env.DB.prepare(`ALTER TABLE licenses ADD COLUMN ${col} ${type}`).run(); };
  await add("expires_at", "INTEGER");      // نهاية التفعيل (فاضي = دائم)
  await add("warned_at", "INTEGER");       // متى أُرسل تنبيه "ينتهي بكرة"
  await add("expired", "INTEGER DEFAULT 0"); // انوقف لأن المدة خلصت
  await add("group_id", "TEXT");
  await add("deleted_at", "INTEGER");      // حذف مؤقت (للتراجع)
  await add("info", "TEXT");               // معلومات الجهاز (JSON)
  await add("health", "TEXT");             // حالة التطبيق (JSON)
  await add("email", "TEXT");              // إيميل TestFlight
  await add("reminded_ver", "TEXT");       // آخر إصدار ذكّرته القواعد فيه
  await add("seq", "INTEGER");             // رقم المستخدم التسلسلي (ABF001)
  await add("consent_at", "INTEGER");      // وافق على الخصوصية والشروط من التطبيق
  const stmts = [
    "CREATE TABLE IF NOT EXISTS groups (id TEXT PRIMARY KEY, name TEXT, color TEXT, features TEXT, created_at INTEGER)",
    "CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY, kind TEXT, days INTEGER, action TEXT, enabled INTEGER DEFAULT 1, created_at INTEGER)",
    "CREATE TABLE IF NOT EXISTS rule_hits (rule_id TEXT, license_id TEXT, ts INTEGER, PRIMARY KEY(rule_id, license_id))",
    "CREATE TABLE IF NOT EXISTS push_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, tokens TEXT, payload TEXT, created_at INTEGER)",
    "CREATE TABLE IF NOT EXISTS support_cmds (id TEXT PRIMARY KEY, license_id TEXT, cmd TEXT, created_at INTEGER, done_at INTEGER)",
    "CREATE TABLE IF NOT EXISTS issues (id INTEGER PRIMARY KEY AUTOINCREMENT, license_id TEXT, kind TEXT, message TEXT, ts INTEGER)",
    "CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, public_jwk TEXT, sign_count INTEGER, name TEXT, created_at INTEGER)",
    "CREATE TABLE IF NOT EXISTS daily_active (day TEXT, license_id TEXT, PRIMARY KEY(day, license_id))",
    "CREATE TABLE IF NOT EXISTS invite_requests (id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, ip TEXT, status TEXT, created_at INTEGER, decided_at INTEGER, license_id TEXT)",
    "CREATE TABLE IF NOT EXISTS blocked_devices (device TEXT PRIMARY KEY, ts INTEGER)",
    "CREATE TABLE IF NOT EXISTS tf_invites (email TEXT PRIMARY KEY, first TEXT, last TEXT, license_id TEXT, invite_id TEXT, user_id TEXT, tester_id TEXT, state TEXT, updated_at INTEGER)",
  ];
  for (const s of stmts) await env.DB.prepare(s).run();
  const { results: tfc } = await env.DB.prepare("PRAGMA table_info(tf_invites)").all();
  if (!tfc.some((c) => c.name === "paused")) await env.DB.prepare("ALTER TABLE tf_invites ADD COLUMN paused INTEGER DEFAULT 0").run();
  if (!tfc.some((c) => c.name === "remove_error")) await env.DB.prepare("ALTER TABLE tf_invites ADD COLUMN remove_error TEXT").run();
  const { results: irc } = await env.DB.prepare("PRAGMA table_info(invite_requests)").all();
  if (!irc.some((c) => c.name === "first")) await env.DB.prepare("ALTER TABLE invite_requests ADD COLUMN first TEXT").run();
  if (!irc.some((c) => c.name === "last")) await env.DB.prepare("ALTER TABLE invite_requests ADD COLUMN last TEXT").run();
  if (!irc.some((c) => c.name === "consent_at")) await env.DB.prepare("ALTER TABLE invite_requests ADD COLUMN consent_at INTEGER").run();
  if (!irc.some((c) => c.name === "policy_ver")) await env.DB.prepare("ALTER TABLE invite_requests ADD COLUMN policy_ver TEXT").run();
  await backfillSeq(env);
}

// ---------------------------------------------------------------- رقم المستخدم ABF001
export const codeOf = (seq) => (seq ? "ABF" + String(seq).padStart(3, "0") : "");
async function nextSeq(env) {
  const r = await env.DB.prepare("SELECT value FROM meta WHERE key='seq_next'").first();
  const m = await env.DB.prepare("SELECT MAX(seq) AS m FROM licenses").first();
  const n = Math.max(parseInt((r && r.value) || "1", 10) || 1, ((m && m.m) || 0) + 1);
  await env.DB.prepare("INSERT INTO meta(key,value) VALUES('seq_next',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(n + 1)).run();
  return n;
}
// الحاليين: المالك أول، بعدها حسب تاريخ التفعيل/الطلب (أجهزة التطبيق القديم AEC- ما تاخذ رقم)
async function backfillSeq(env) {
  const { results } = await env.DB.prepare("SELECT id FROM licenses WHERE seq IS NULL AND device LIKE 'ABF-%' ORDER BY COALESCE(activated_at, issued_at)").all();
  if (!results.length) return;
  const owner = await env.DB.prepare("SELECT value FROM meta WHERE key='notify_license'").first();
  const hasAny = await env.DB.prepare("SELECT COUNT(*) AS n FROM licenses WHERE seq IS NOT NULL").first();
  const ids = results.map((r) => r.id);
  if (!(hasAny && hasAny.n) && owner && ids.includes(owner.value)) { ids.splice(ids.indexOf(owner.value), 1); ids.unshift(owner.value); }
  for (const id of ids) await env.DB.prepare("UPDATE licenses SET seq=? WHERE id=?").bind(await nextSeq(env), id).run();
}
export async function userCode(env, id) {
  let row = await env.DB.prepare("SELECT seq FROM licenses WHERE id=?").bind(id).first();
  if (!row) return "";
  if (!row.seq) { const n = await nextSeq(env); await env.DB.prepare("UPDATE licenses SET seq=? WHERE id=?").bind(n, id).run(); return codeOf(n); }
  return codeOf(row.seq);
}

// ---------------------------------------------------------------- إعدادات
const SETTINGS_DEFAULT = {
  quiet: { on: false, start: "00:00", end: "08:00" },
  minVersion: "",
  whatsNew: { version: "", text: "" },
  tfFollow: false, // إيقاف الحساب يوقف TestFlight عنه
  autoActivate: true, // من وافقت على دعوته من الموقع يتفعّل تلقائياً
  autoDays: 0, // مدة التفعيل التلقائي بالأيام (0 = دائم)
  ownerName: "", // اسمك للترحيب في اللوحة
};
export async function getSettings(env, meta) {
  try { return { ...SETTINGS_DEFAULT, ...JSON.parse((await meta(env, "settings")) || "{}") }; }
  catch { return { ...SETTINGS_DEFAULT }; }
}

// ---------------------------------------------------------------- أوقات الهدوء
const riyadhDay = (ms) => new Date(ms + RIYADH_OFFSET).toISOString().slice(0, 10);
async function weekActivity(env, span = 7) {
  const now = Date.now(), days = [];
  for (let i = span - 1; i >= 0; i--) days.push(riyadhDay(now - i * DAY));
  const { results } = await env.DB.prepare("SELECT day, COUNT(*) AS n FROM daily_active WHERE day>=? GROUP BY day").bind(days[0]).all();
  const map = Object.fromEntries(results.map((r) => [r.day, r.n]));
  const uniq = await env.DB.prepare("SELECT COUNT(DISTINCT license_id) AS n FROM daily_active WHERE day>=?").bind(days[0]).first();
  return { days: days.map((d) => ({ day: d, wd: new Date(d + "T12:00:00Z").getUTCDay(), n: map[d] || 0 })), unique: (uniq && uniq.n) || 0 };
}
function riyadhMinutes(now = Date.now()) {
  const d = new Date(now + RIYADH_OFFSET);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
const toMin = (hhmm) => { const [h, m] = String(hhmm || "0:0").split(":").map((n) => parseInt(n, 10) || 0); return h * 60 + m; };
export function inQuiet(settings, now = Date.now()) {
  const q = settings.quiet || {};
  if (!q.on) return false;
  const t = riyadhMinutes(now), s = toMin(q.start), e = toMin(q.end);
  return s <= e ? t >= s && t < e : t >= s || t < e;
}
// إرسال إشعار ظاهر: وقت الهدوء ← ينتظر في الطابور ويوصل بعده
export async function deliver(env, meta, tokens, payload) {
  tokens = [...new Set(tokens || [])];
  if (!tokens.length) return { sent: 0, failed: 0, queued: 0, devices: 0 };
  const settings = await getSettings(env, meta);
  if (inQuiet(settings)) {
    await env.DB.prepare("INSERT INTO push_queue(tokens,payload,created_at) VALUES(?,?,?)")
      .bind(JSON.stringify(tokens), JSON.stringify(payload), Date.now()).run();
    return { sent: 0, failed: 0, queued: tokens.length, devices: tokens.length };
  }
  const r = await Push.sendToAll(tokens, payload, env);
  for (const t of r.gone) await env.DB.prepare("DELETE FROM push_tokens WHERE token=?").bind(t).run();
  return { sent: r.sent, failed: r.failed, queued: 0, devices: tokens.length };
}
async function flushQueue(env, meta) {
  const settings = await getSettings(env, meta);
  if (inQuiet(settings) || !Push.pushConfigured(env)) return;
  const { results } = await env.DB.prepare("SELECT * FROM push_queue ORDER BY id LIMIT 50").all();
  for (const q of results) {
    try {
      const r = await Push.sendToAll(JSON.parse(q.tokens), JSON.parse(q.payload), env);
      for (const t of r.gone) await env.DB.prepare("DELETE FROM push_tokens WHERE token=?").bind(t).run();
    } catch (e) { console.error("queue", e); }
    await env.DB.prepare("DELETE FROM push_queue WHERE id=?").bind(q.id).run();
  }
}

// ---------------------------------------------------------------- مساعدات
async function tokensOf(env, ids) {
  let out = [];
  for (const id of ids) {
    const lic = await env.DB.prepare("SELECT device FROM licenses WHERE id=?").bind(id).first();
    const { results } = await env.DB.prepare(
      "SELECT DISTINCT token FROM push_tokens WHERE license_id=? OR (device<>'' AND device=?)"
    ).bind(id, (lic && lic.device) || "").all();
    out = out.concat(results.map((r) => r.token));
  }
  return [...new Set(out)];
}
const uid = () => L.randomId(10);
const parseJSON = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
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

// ---------------------------------------------------------------- فحص التطبيق (/api/check)
// يُنادى من worker.js بعد ما يلقى الترخيص: يحفظ معلومات الجهاز، يطبّق انتهاء المدة،
// ويرجع الإضافات: أقل إصدار، ما الجديد، مزايا المجموعة، أوامر الدعم.
export async function onCheck(env, meta, lic, body) {
  const now = Date.now();
  const out = {};
  if (!lic) return out;
  const row = await env.DB.prepare("SELECT * FROM licenses WHERE id=?").bind(lic.id).first();
  if (!row) return out;
  // معلومات الجهاز والحالة
  const info = body.info && typeof body.info === "object" ? JSON.stringify(trimObj(body.info)) : null;
  const health = body.health && typeof body.health === "object" ? JSON.stringify(trimObj(body.health)) : null;
  if (info || health)
    await env.DB.prepare("UPDATE licenses SET info=COALESCE(?,info), health=COALESCE(?,health) WHERE id=?")
      .bind(info, health, lic.id).run();
  // تأكيد تنفيذ أوامر الدعم
  if (Array.isArray(body.ack)) {
    for (const id of body.ack.slice(0, 20))
      await env.DB.prepare("UPDATE support_cmds SET done_at=? WHERE id=? AND license_id=?").bind(now, String(id), lic.id).run();
  }
  // انتهاء المدة: يتوقف لحاله
  if (row.status === "active" && row.expires_at && row.expires_at <= now) {
    await env.DB.prepare("UPDATE licenses SET status='revoked', expired=1 WHERE id=?").bind(lic.id).run();
    lic.status = "revoked";
    out.expired = true;
  }
  if (lic.status === "active") {
    await env.DB.prepare("INSERT OR IGNORE INTO daily_active(day,license_id) VALUES(?,?)").bind(riyadhDay(now), lic.id).run();
  }
  const settings = await getSettings(env, meta);
  if (settings.minVersion) out.minVersion = settings.minVersion;
  if (settings.whatsNew && settings.whatsNew.version && settings.whatsNew.text) out.whatsNew = settings.whatsNew;
  if (row.expires_at) out.expiresAt = row.expires_at;
  out.code = row.seq ? codeOf(row.seq) : await userCode(env, lic.id);
  // مزايا المجموعة
  if (row.group_id) {
    const g = await env.DB.prepare("SELECT features FROM groups WHERE id=?").bind(row.group_id).first();
    out.features = parseJSON(g && g.features, {});
  } else out.features = {};
  // أوامر الدعم المعلّقة (آخر ساعة)
  const { results } = await env.DB.prepare(
    "SELECT id,cmd FROM support_cmds WHERE license_id=? AND done_at IS NULL AND created_at>? ORDER BY created_at"
  ).bind(lic.id, now - 3600000).all();
  out.commands = results;
  return out;
}

// بلاغ عطل من التطبيق (/api/report) — عام، مربوط برقم الجهاز
export async function onReport(env, body) {
  const device = (body.device || "").toString().trim().toUpperCase();
  const lic = await env.DB.prepare("SELECT id FROM licenses WHERE device=? AND deleted_at IS NULL").bind(device).first();
  if (!lic) return json({ ok: false }, 200);
  const kind = (body.kind || "error").toString().slice(0, 30);
  const message = (body.message || "").toString().slice(0, 300);
  // نفس العطل خلال ساعة = مرة وحدة
  const dup = await env.DB.prepare("SELECT id FROM issues WHERE license_id=? AND kind=? AND ts>?")
    .bind(lic.id, kind, Date.now() - 3600000).first();
  if (!dup) await env.DB.prepare("INSERT INTO issues(license_id,kind,message,ts) VALUES(?,?,?,?)")
    .bind(lic.id, kind, message, Date.now()).run();
  await env.DB.prepare("DELETE FROM issues WHERE ts<?").bind(Date.now() - 14 * DAY).run();
  return json({ ok: true }, 200);
}

// أعطال مستنتجة من حالة التطبيق
export function healthIssues(lic, now = Date.now()) {
  const h = parseJSON(lic.health, {}) || {};
  const out = [];
  if (lic.status !== "active") return out;
  if (h.chatgpt === false) out.push({ kind: "chatgpt", text: "ما سجّل دخول ChatGPT" });
  if (h.watchPaired === false) out.push({ kind: "nowatch", text: "ما عنده ساعة مربوطة", soft: true });
  else if (h.watchApp === false) out.push({ kind: "watchapp", text: "التطبيق مو مثبّت على الساعة" });
  if (h.push === false) out.push({ kind: "push", text: "الإشعارات مقفلة" });
  if (lic.last_seen && now - lic.last_seen > 7 * DAY) out.push({ kind: "inactive", text: "ما فتح التطبيق من " + Math.floor((now - lic.last_seen) / DAY) + " يوم", soft: true });
  return out;
}

// ---------------------------------------------------------------- التنبيهات الذكية
export async function smartAlerts(env, meta, licenses) {
  const now = Date.now();
  const active = licenses.filter((l) => l.status === "active");
  let latest = "";
  for (const l of licenses) if (l.version && cmpVersion(l.version, latest) > 0) latest = l.version;
  const alerts = [];
  const inactive = active.filter((l) => l.last_seen && now - l.last_seen > 7 * DAY).length;
  if (inactive) alerts.push({ kind: "inactive", tone: "gold", text: `${inactive} ما فتحوا التطبيق من أسبوع` });
  const old = active.filter((l) => l.version && latest && cmpVersion(l.version, latest) < 0).length;
  if (old) alerts.push({ kind: "old", tone: "gold", text: `${old} على إصدار قديم` });
  const soon = active.filter((l) => l.expires_at && l.expires_at - now < 3 * DAY && l.expires_at > now).length;
  if (soon) alerts.push({ kind: "expiring", tone: "gold", text: `${soon} ينتهي تفعيلهم خلال ٣ أيام` });
  const broken = active.filter((l) => healthIssues(l, now).some((i) => !i.soft)).length;
  if (broken) alerts.push({ kind: "issues", tone: "red", text: `${broken} عندهم مشكلة في التطبيق` });
  const inv = await env.DB.prepare("SELECT COUNT(*) AS n FROM invite_requests WHERE status='pending'").first();
  if (inv && inv.n) alerts.push({ kind: "invites", tone: "mint", text: `${inv.n} طلب دعوة جديد من الموقع` });
  const tfe = await env.DB.prepare("SELECT COUNT(*) AS n FROM tf_invites WHERE remove_error IS NOT NULL").first();
  if (tfe && tfe.n) alerts.push({ kind: "tf_error", tone: "red", text: `${tfe.n} تعذّر حذفهم من Apple` });
  const pending = licenses.filter((l) => l.status === "pending").length;
  if (pending) alerts.push({ kind: "pending", tone: "mint", text: `${pending} طلب تفعيل ينتظرك` });
  const q = await env.DB.prepare("SELECT COUNT(*) AS n FROM push_queue").first();
  if (q && q.n) alerts.push({ kind: "queue", tone: "mint", text: `${q.n} إشعار ينتظر انتهاء وقت الهدوء` });
  return alerts;
}

// ---------------------------------------------------------------- المهام الدورية (كل ١٠ دقايق)
export async function scheduled(env, h) {
  const now = Date.now();
  const { meta } = h;
  // ١) انتهاء المدة
  const { results: due } = await env.DB.prepare(
    "SELECT id,name FROM licenses WHERE status='active' AND expires_at IS NOT NULL AND expires_at<=? AND deleted_at IS NULL"
  ).bind(now).all();
  for (const l of due) {
    await env.DB.prepare("UPDATE licenses SET status='revoked', expired=1 WHERE id=?").bind(l.id).run();
    await h.audit(env, "expired", l.name);
    await h.silentRecheck(env, await h.tokensFor(env, l.id));
  }
  // ٢) تنبيه المالك قبل الانتهاء بيوم
  const { results: soon } = await env.DB.prepare(
    "SELECT id,name FROM licenses WHERE status='active' AND expires_at IS NOT NULL AND expires_at>? AND expires_at<=? AND warned_at IS NULL AND deleted_at IS NULL"
  ).bind(now, now + DAY).all();
  const owner = await meta(env, "notify_license");
  for (const l of soon) {
    await env.DB.prepare("UPDATE licenses SET warned_at=? WHERE id=?").bind(now, l.id).run();
    if (owner && Push.pushConfigured(env))
      await deliver(env, meta, await tokensOf(env, [owner]), { title: "AboFahad", body: `تفعيل ${l.name || "صديق"} ينتهي بكرة` });
  }
  // ٣) القواعد التلقائية
  await runRules(env, h);
  // ٤) طابور الهدوء
  await flushQueue(env, meta);
  await env.DB.prepare("DELETE FROM daily_active WHERE day<?").bind(riyadhDay(now - 60 * DAY)).run();
  // ٥) تنظيف المحذوف مؤقتاً (بعد انتهاء وقت التراجع)
  await purgeDeleted(env, h);
  // ٦) مزامنة TestFlight
  try { await tfSync(env); } catch (e) { console.error("tfSync", e); }
  // ٧) تنبيه المالك إذا تكرر عطل عند أكثر من شخص
  await issueAlert(env, h);
}

export async function purgeDeleted(env, h) {
  const { results } = await env.DB.prepare("SELECT id,email,device FROM licenses WHERE deleted_at IS NOT NULL AND deleted_at<?")
    .bind(Date.now() - 20000).all();
  for (const l of results) {
    const tokens = await h.tokensFor(env, l.id);
    await env.DB.prepare("DELETE FROM licenses WHERE id=?").bind(l.id).run();
    // جهاز حذفته أو رفضته: ما يتفعّل تلقائياً مرة ثانية، طلبه الجديد ينتظر موافقتك
    if (l.device) await env.DB.prepare("INSERT INTO blocked_devices(device,ts) VALUES(?,?) ON CONFLICT(device) DO UPDATE SET ts=excluded.ts").bind(l.device, Date.now()).run();
    await env.DB.prepare("DELETE FROM support_cmds WHERE license_id=?").bind(l.id).run();
    await h.dropTokens(env, tokens);
    if (l.email && tfConfigured(env)) {
      try { await tfRemove(env, l.email); }
      catch (e) { console.error("tfRemove", e.message); await h.audit(env, "tf_remove_fail", l.email); }
    }
  }
}

async function issueAlert(env, h) {
  const { results } = await env.DB.prepare(
    "SELECT kind, COUNT(DISTINCT license_id) AS n FROM issues WHERE ts>? GROUP BY kind HAVING n>=2"
  ).bind(Date.now() - 6 * 3600000).all();
  if (!results.length) return;
  const owner = await h.meta(env, "notify_license");
  if (!owner || !Push.pushConfigured(env)) return;
  for (const r of results) {
    const key = "issue_alert_" + r.kind;
    const last = parseInt((await h.meta(env, key)) || "0", 10);
    if (Date.now() - last < 6 * 3600000) continue;
    await h.setMeta(env, key, String(Date.now()));
    await deliver(env, h.meta, await tokensOf(env, [owner]), { title: "AboFahad", body: `فيه عطل متكرر عند ${r.n} أشخاص (${ISSUE_NAMES[r.kind] || r.kind})` });
  }
}
const ISSUE_NAMES = { sync: "مزامنة المحادثات", watch: "الساعة", chatgpt: "جلسة ChatGPT", push: "الإشعارات" };

// ---------------------------------------------------------------- القواعد
const RULE_KINDS = ["inactive", "old_version", "no_chatgpt"];
const RULE_ACTIONS = ["notify_owner", "remind_user", "suspend"];
async function runRules(env, h) {
  const { results: rules } = await env.DB.prepare("SELECT * FROM rules WHERE enabled=1").all();
  if (!rules.length) return;
  const now = Date.now();
  const { results: lics } = await env.DB.prepare("SELECT * FROM licenses WHERE status='active' AND deleted_at IS NULL").all();
  let latest = "";
  for (const l of lics) if (l.version && cmpVersion(l.version, latest) > 0) latest = l.version;
  const owner = await h.meta(env, "notify_license");
  for (const rule of rules) {
    const days = Math.max(1, rule.days || 1);
    for (const l of lics) {
      if (l.id === owner) continue;
      let hit = false, why = "";
      if (rule.kind === "inactive" && l.last_seen && now - l.last_seen > days * DAY) { hit = true; why = `ما فتح التطبيق من ${days} يوم`; }
      if (rule.kind === "old_version" && latest && l.version && cmpVersion(l.version, latest) < 0 && l.reminded_ver !== latest) {
        // نعطيه "days" يوم من أول ما يصير إصدار جديد (نقيسه من آخر ظهور بعد الإصدار)
        hit = true; why = "على إصدار قديم";
      }
      if (rule.kind === "no_chatgpt") {
        const hh = parseJSON(l.health, {}) || {};
        if (hh.chatgpt === false && l.activated_at && now - l.activated_at > days * DAY) { hit = true; why = "ما سجّل دخول ChatGPT"; }
      }
      if (!hit) continue;
      // كل قاعدة تشتغل مرة وحدة لكل شخص كل (days) يوم
      const prev = await env.DB.prepare("SELECT ts FROM rule_hits WHERE rule_id=? AND license_id=?").bind(rule.id, l.id).first();
      if (prev && now - prev.ts < days * DAY) continue;
      await env.DB.prepare("INSERT INTO rule_hits(rule_id,license_id,ts) VALUES(?,?,?) ON CONFLICT(rule_id,license_id) DO UPDATE SET ts=excluded.ts")
        .bind(rule.id, l.id, now).run();
      if (rule.action === "suspend") {
        await env.DB.prepare("UPDATE licenses SET status='revoked' WHERE id=?").bind(l.id).run();
        await h.audit(env, "rule_suspend", l.name);
        await h.silentRecheck(env, await h.tokensFor(env, l.id));
      } else if (rule.action === "remind_user" && Push.pushConfigured(env)) {
        const body = rule.kind === "old_version" ? "يرجى تحديث التطبيق من TestFlight"
          : rule.kind === "no_chatgpt" ? "سجّل دخولك في ChatGPT داخل AboFahad عشان تشتغل الساعة"
          : "اشتقنا لك! افتح AboFahad";
        await deliver(env, h.meta, await tokensOf(env, [l.id]), { title: "AboFahad", body });
        if (rule.kind === "old_version") await env.DB.prepare("UPDATE licenses SET reminded_ver=? WHERE id=?").bind(latest, l.id).run();
        await h.audit(env, "rule_remind", l.name);
      } else if (rule.action === "notify_owner" && owner && Push.pushConfigured(env)) {
        await deliver(env, h.meta, await tokensOf(env, [owner]), { title: "AboFahad", body: `${l.name || "صديق"}: ${why}` });
      }
    }
  }
}

// ---------------------------------------------------------------- TestFlight (App Store Connect API)
const ASC = "https://api.appstoreconnect.apple.com";
export const tfConfigured = (env) => !!(env.ASC_KEY && env.ASC_KEY_ID && env.ASC_ISSUER_ID && env.ASC_APP_ID);
async function ascToken(env) {
  const now = Math.floor(Date.now() / 1000);
  return Push.signES256(env.ASC_KEY, { alg: "ES256", kid: env.ASC_KEY_ID, typ: "JWT" },
    { iss: env.ASC_ISSUER_ID, iat: now, exp: now + 1100, aud: "appstoreconnect-v1" });
}
async function asc(env, method, path, body) {
  const res = await fetch(ASC + path, {
    method,
    headers: { authorization: "Bearer " + (await ascToken(env)), "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? parseJSON(text, {}) : {};
  if (!res.ok) {
    const msg = (data && data.errors && data.errors[0] && (data.errors[0].detail || data.errors[0].title)) || ("HTTP " + res.status);
    throw new Error("App Store Connect: " + msg);
  }
  return data;
}
async function tfGroupId(env) {
  if (env.ASC_GROUP_ID) return env.ASC_GROUP_ID;
  const r = await asc(env, "GET", `/v1/apps/${env.ASC_APP_ID}/betaGroups?filter[isInternalGroup]=true&limit=5`);
  return r.data && r.data[0] && r.data[0].id;
}
export async function tfInvite(env, { email, first, last, licenseId }) {
  email = (email || "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("إيميل غير صحيح");
  first = (first || "").trim() || "Friend"; last = (last || "").trim() || "AboFahad";
  // موجود أصلاً كمستخدم؟ نضيفه للمجموعة على طول
  const users = await asc(env, "GET", `/v1/users?filter[username]=${encodeURIComponent(email)}&limit=1`);
  let state = "invited", inviteId = "", userId = "";
  if (users.data && users.data.length) {
    userId = users.data[0].id; state = "accepted";
  } else {
    const r = await asc(env, "POST", "/v1/userInvitations", {
      data: {
        type: "userInvitations",
        attributes: { email, firstName: first, lastName: last, roles: ["DEVELOPER"], allAppsVisible: false, provisioningAllowed: false },
        relationships: { visibleApps: { data: [{ type: "apps", id: env.ASC_APP_ID }] } },
      },
    });
    inviteId = r.data && r.data.id;
  }
  await env.DB.prepare(
    "INSERT INTO tf_invites(email,first,last,license_id,invite_id,user_id,state,updated_at) VALUES(?,?,?,?,?,?,?,?) " +
    "ON CONFLICT(email) DO UPDATE SET first=excluded.first,last=excluded.last,license_id=COALESCE(excluded.license_id,tf_invites.license_id),invite_id=excluded.invite_id,user_id=excluded.user_id,state=excluded.state,updated_at=excluded.updated_at,remove_error=NULL"
  ).bind(email, first, last, licenseId || null, inviteId, userId, state, Date.now()).run();
  if (licenseId) await env.DB.prepare("UPDATE licenses SET email=? WHERE id=?").bind(email, licenseId).run();
  if (userId) await tfAddTester(env, email);
  return { state };
}
async function tfAddTester(env, email) {
  const inv = await env.DB.prepare("SELECT * FROM tf_invites WHERE email=?").bind(email).first();
  if (!inv || inv.tester_id) return;
  const group = await tfGroupId(env);
  if (!group) throw new Error("ما لقيت مجموعة TestFlight داخلية");
  let testerId = "";
  const found = await asc(env, "GET", `/v1/betaTesters?filter[email]=${encodeURIComponent(email)}&limit=1`);
  if (found.data && found.data.length) {
    testerId = found.data[0].id;
    await asc(env, "POST", `/v1/betaGroups/${group}/relationships/betaTesters`, { data: [{ type: "betaTesters", id: testerId }] });
  } else {
    const r = await asc(env, "POST", "/v1/betaTesters", {
      data: {
        type: "betaTesters",
        attributes: { email, firstName: inv.first || "Friend", lastName: inv.last || "AboFahad" },
        relationships: { betaGroups: { data: [{ type: "betaGroups", id: group }] } },
      },
    });
    testerId = r.data && r.data.id;
  }
  await env.DB.prepare("UPDATE tf_invites SET tester_id=?, state='tester', updated_at=? WHERE email=?").bind(testerId, Date.now(), email).run();
}
// يتابع الدعوات: إذا قبل الشخص الدعوة نضيفه للمجموعة، ونقرأ حالة التثبيت
export async function tfSync(env) {
  if (!tfConfigured(env)) return;
  const { results } = await env.DB.prepare("SELECT * FROM tf_invites").all();
  for (const inv of results) {
    try {
      if (!inv.user_id) {
        const u = await asc(env, "GET", `/v1/users?filter[username]=${encodeURIComponent(inv.email)}&limit=1`);
        if (u.data && u.data.length) {
          await env.DB.prepare("UPDATE tf_invites SET user_id=?, state='accepted', updated_at=? WHERE email=?").bind(u.data[0].id, Date.now(), inv.email).run();
          await tfAddTester(env, inv.email);
        }
      } else if (!inv.tester_id) {
        await tfAddTester(env, inv.email);
      } else {
        const t = await asc(env, "GET", `/v1/betaTesters/${inv.tester_id}`);
        const st = t.data && t.data.attributes && t.data.attributes.state; // INVITED / ACCEPTED / INSTALLED
        if (st) await env.DB.prepare("UPDATE tf_invites SET state=?, updated_at=? WHERE email=?").bind(st.toLowerCase(), Date.now(), inv.email).run();
      }
    } catch (e) { console.error("tfSync item", inv.email, e.message); }
  }
}
// الحذف يبدأ من Apple: نبحث بالإيميل نفسه (حتى لو ما عندنا سجل محلي) ونلغي الدعوة ونشيله من المختبرين ومن الفريق.
// إذا فشل شي ما نحذف السجل المحلي، ونرجّع السبب عشان يطلع لك في اللوحة.
const PROTECTED_ROLES = ["ACCOUNT_HOLDER", "ADMIN"];
const isGone = (e) => /404|not.?found|does not exist|NOT_FOUND/i.test(String(e && e.message));
async function appleFind(env, email) {
  const q = encodeURIComponent(email);
  const [inv, users, testers] = await Promise.all([
    asc(env, "GET", `/v1/userInvitations?filter[email]=${q}&limit=10`),
    asc(env, "GET", `/v1/users?filter[username]=${q}&limit=10`),
    asc(env, "GET", `/v1/betaTesters?filter[email]=${q}&limit=10`),
  ]);
  return { invites: inv.data || [], users: users.data || [], testers: testers.data || [] };
}
export async function tfRemove(env, email) {
  email = String(email || "").trim().toLowerCase();
  if (!email) throw new Error("إيميل غير صحيح");
  if (!tfConfigured(env)) throw new Error("ربط TestFlight غير مُعدّ في الخادم");
  const errors = [];
  let found;
  try { found = await appleFind(env, email); }
  catch (e) { errors.push(e.message); }
  if (found && found.users.some((u) => ((u.attributes && u.attributes.roles) || []).some((r) => PROTECTED_ROLES.includes(r))))
    throw new Error("هذا حساب مدير في Apple وما ينحذف من اللوحة");
  if (found) {
    for (const t of found.testers) { try { await asc(env, "DELETE", `/v1/betaTesters/${t.id}`); } catch (e) { if (!isGone(e)) errors.push(e.message); } }
    for (const i of found.invites) { try { await asc(env, "DELETE", `/v1/userInvitations/${i.id}`); } catch (e) { if (!isGone(e)) errors.push(e.message); } }
    for (const u of found.users) {
      try { await asc(env, "DELETE", `/v1/users/${u.id}`); } catch (e) { if (!isGone(e)) errors.push(e.message); }
    }
  }
  if (errors.length) {
    const msg = "تعذّر الحذف من Apple: " + errors[0].replace(/^App Store Connect:\s*/, "");
    await env.DB.prepare("UPDATE tf_invites SET remove_error=?, updated_at=? WHERE email=?").bind(msg, Date.now(), email).run();
    throw new Error(msg);
  }
  await env.DB.prepare("DELETE FROM tf_invites WHERE email=?").bind(email).run();
  // الدعوة انحذفت من Apple: ما تطلع في الربط ولا ينربط فيها جوال جديد
  await env.DB.prepare("UPDATE invite_requests SET status='removed' WHERE email=? AND status='approved'").bind(email).run();
  return { removed: true };
}
// القائمة من Apple مباشرة + السجل المحلي: تطلع الدعوات اللي ما نعرفها (مثل اللي انلغت محلياً وبقت عند Apple)
async function tfStatus(env) {
  const { results } = await env.DB.prepare(
    "SELECT t.email,t.first,t.last,t.license_id,t.state,t.paused,t.updated_at,t.tester_id,t.remove_error, l.name AS lic_name, l.version AS lic_version, l.seq AS lic_seq, l.status AS lic_status " +
    "FROM tf_invites t LEFT JOIN licenses l ON l.id=t.license_id ORDER BY t.updated_at DESC"
  ).all();
  for (const r of results) r.lic_code = codeOf(r.lic_seq);
  if (!tfConfigured(env)) return { configured: false, invites: results };
  let users, invs, testers;
  try {
    [users, invs, testers] = await Promise.all([
      asc(env, "GET", "/v1/users?limit=200&fields[users]=username,firstName,lastName,roles"),
      asc(env, "GET", "/v1/userInvitations?limit=200&fields[userInvitations]=email,firstName,lastName,roles"),
      asc(env, "GET", `/v1/betaTesters?filter[apps]=${env.ASC_APP_ID}&limit=200&fields[betaTesters]=email,firstName,lastName,state`),
    ]);
  } catch (e) { return { configured: true, error: e.message, invites: results }; }
  const map = new Map(results.map((r) => [String(r.email).toLowerCase(), { ...r, apple: false }]));
  const row = (email, first, last) => {
    email = String(email || "").toLowerCase();
    if (!email) return null;
    if (!map.has(email)) map.set(email, { email, first: first || "", last: last || "", state: "", orphan: true, apple: false, updated_at: null });
    const r = map.get(email);
    if (!r.first && first) r.first = first;
    if (!r.last && last) r.last = last;
    return r;
  };
  for (const i of invs.data || []) {
    const a = i.attributes || {}, r = row(a.email, a.firstName, a.lastName);
    if (r) { r.apple = true; if (r.orphan) r.state = "invited"; }
  }
  for (const u of users.data || []) {
    const a = u.attributes || {};
    if ((a.roles || []).some((x) => PROTECTED_ROLES.includes(x))) { const k = String(a.username || "").toLowerCase(); if (map.has(k)) map.get(k).protected = true; continue; }
    const r = row(a.username, a.firstName, a.lastName);
    if (r) { r.apple = true; if (r.orphan && !r.state) r.state = "accepted"; }
  }
  for (const t of testers.data || []) {
    const a = t.attributes || {}, r = row(a.email, a.firstName, a.lastName);
    if (r) { r.apple = true; if (r.orphan && a.state) r.state = String(a.state).toLowerCase(); else if (r.orphan) r.state = "tester"; }
  }
  for (const r of map.values()) if (!r.apple && !r.protected && !r.remove_error) r.state = "gone";
  const members = (users.meta && users.meta.paging && users.meta.paging.total) || (users.data || []).length;
  const pending = (invs.meta && invs.meta.paging && invs.meta.paging.total) || (invs.data || []).length;
  const list = [...map.values()].filter((r) => !r.protected);
  list.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
  return { configured: true, seats: members + pending, members, pending, limit: 100, invites: list };
}
// دعوة موجودة عند Apple بس: نسوي لها سجل محلي عشان تقدر تتحكم فيها
async function tfAdopt(env, email, first, last) {
  const have = await env.DB.prepare("SELECT email FROM tf_invites WHERE email=?").bind(email).first();
  if (have) return;
  const f = await appleFind(env, email);
  const inv = f.invites[0], user = f.users[0], tester = f.testers[0];
  if (!inv && !user && !tester) throw new Error("غير موجود");
  const a = (inv || user || tester).attributes || {};
  const state = tester ? String((tester.attributes && tester.attributes.state) || "tester").toLowerCase() : user ? "accepted" : "invited";
  await env.DB.prepare("INSERT INTO tf_invites(email,first,last,invite_id,user_id,tester_id,state,updated_at) VALUES(?,?,?,?,?,?,?,?)")
    .bind(email, first || a.firstName || "", last || a.lastName || "", inv ? inv.id : "", user ? user.id : "", tester ? tester.id : "", state, Date.now()).run();
}
// إعادة إرسال الدعوة: قبل القبول نعيد دعوة الفريق، بعده نعيد دعوة TestFlight
async function tfResend(env, email) {
  await tfAdopt(env, email);
  const inv = await env.DB.prepare("SELECT * FROM tf_invites WHERE email=?").bind(email).first();
  if (!inv) throw new Error("غير موجود");
  if (!inv.user_id) {
    if (inv.invite_id) { try { await asc(env, "DELETE", `/v1/userInvitations/${inv.invite_id}`); } catch {} }
    await env.DB.prepare("UPDATE tf_invites SET invite_id='' WHERE email=?").bind(email).run();
    return tfInvite(env, { email, first: inv.first, last: inv.last, licenseId: inv.license_id });
  }
  if (!inv.tester_id) { await tfAddTester(env, email); return { state: "tester" }; }
  await asc(env, "POST", "/v1/betaTesterInvitations", {
    data: { type: "betaTesterInvitations", relationships: {
      app: { data: { type: "apps", id: env.ASC_APP_ID } },
      betaTester: { data: { type: "betaTesters", id: inv.tester_id } },
    } },
  });
  return { state: inv.state };
}
// إيقاف مؤقت: يطلع من مجموعة TestFlight (ما توصله النسخ) ويبقى في الفريق
async function tfPause(env, email, pause) {
  await tfAdopt(env, email);
  const inv = await env.DB.prepare("SELECT * FROM tf_invites WHERE email=?").bind(email).first();
  if (!inv) throw new Error("غير موجود");
  if (inv.tester_id) {
    const group = await tfGroupId(env);
    const data = { data: [{ type: "betaTesters", id: inv.tester_id }] };
    try { await asc(env, pause ? "DELETE" : "POST", `/v1/betaGroups/${group}/relationships/betaTesters`, data); }
    catch (e) { if (!/already|not found|404|409/i.test(e.message)) throw e; }
  }
  await env.DB.prepare("UPDATE tf_invites SET paused=?, updated_at=? WHERE email=?").bind(pause ? 1 : 0, Date.now(), email).run();
}
// إذا مفعّل في الإعدادات: إيقاف الحساب يوقف TestFlight عنه، والتفعيل يرجّعه
export async function tfFollow(env, meta, licenseId, pause) {
  try {
    if (!tfConfigured(env)) return;
    const s = await getSettings(env, meta);
    if (!s.tfFollow) return;
    const inv = await env.DB.prepare("SELECT email FROM tf_invites WHERE license_id=?").bind(licenseId).first();
    if (inv) await tfPause(env, inv.email, pause);
  } catch (e) { console.error("tfFollow", e.message); }
}

// ---------------------------------------------------------------- Codemagic
const CM = "https://api.codemagic.io";
export const cmConfigured = (env) => !!(env.CODEMAGIC_TOKEN && env.CODEMAGIC_APP_ID);
async function cm(env, method, path, body) {
  const res = await fetch(CM + path, {
    method, headers: { "x-auth-token": env.CODEMAGIC_TOKEN, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = parseJSON(await res.text(), {});
  if (!res.ok) throw new Error("Codemagic: " + ((data && (data.error || data.message)) || res.status));
  return data;
}
async function buildStart(env, h) {
  const r = await cm(env, "POST", "/builds", {
    appId: env.CODEMAGIC_APP_ID,
    workflowId: env.CODEMAGIC_WORKFLOW || "abofahad-testflight",
    branch: env.CODEMAGIC_BRANCH || "friends",
  });
  await h.setMeta(env, "last_build", r.buildId || "");
  await h.audit(env, "build", "");
  return { buildId: r.buildId };
}
async function buildStatus(env, h) {
  const id = await h.meta(env, "last_build");
  if (!id) return { configured: true, build: null };
  const r = await cm(env, "GET", "/builds/" + id);
  const b = r.build || {};
  return {
    configured: true,
    build: {
      id, status: b.status, startedAt: b.startedAt, finishedAt: b.finishedAt, index: b.index,
      steps: (b.buildActions || []).map((a) => ({ name: a.name, status: a.status })),
    },
  };
}

// ---------------------------------------------------------------- المساعد الذكي
const AI_TOOLS = [
  { name: "approve", description: "تفعيل طلب أو حساب", input_schema: { type: "object", properties: { id: { type: "string" }, days: { type: "integer", description: "مدة التفعيل بالأيام، 0 = دائم" } }, required: ["id"] } },
  { name: "suspend", description: "إيقاف حساب", input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "enable", description: "إعادة تفعيل حساب موقوف", input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "delete", description: "حذف حساب نهائياً", input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "set_expiry", description: "تحديد مدة التفعيل من الآن بالأيام (0 = دائم)", input_schema: { type: "object", properties: { id: { type: "string" }, days: { type: "integer" } }, required: ["id", "days"] } },
  { name: "message", description: "إرسال إشعار لشخص", input_schema: { type: "object", properties: { id: { type: "string" }, text: { type: "string" } }, required: ["id", "text"] } },
  { name: "message_all", description: "إرسال إشعار لكل المفعّلين", input_schema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } },
  { name: "set_group", description: "نقل شخص لمجموعة (group_id فاضي = بدون مجموعة)", input_schema: { type: "object", properties: { id: { type: "string" }, group_id: { type: "string" } }, required: ["id", "group_id"] } },
];
export const aiConfigured = (env) => !!env.ANTHROPIC_API_KEY;
async function assistant(env, h, body) {
  const { results: lics } = await env.DB.prepare(
    "SELECT id,name,status,version,last_seen,expires_at,group_id,health FROM licenses WHERE deleted_at IS NULL"
  ).all();
  const { results: groups } = await env.DB.prepare("SELECT id,name FROM groups").all();
  const now = Date.now();
  const people = lics.map((l) => ({
    id: l.id, name: l.name, status: l.status, version: l.version,
    last_seen_days: l.last_seen ? Math.floor((now - l.last_seen) / DAY) : null,
    expires_in_days: l.expires_at ? Math.ceil((l.expires_at - now) / DAY) : null,
    group: (groups.find((g) => g.id === l.group_id) || {}).name || null,
    issues: healthIssues(l, now).map((i) => i.text),
  }));
  const system = `أنت مساعد لوحة إدارة تطبيق AboFahad. ترد بالعربي باختصار (لهجة سعودية خفيفة).
البيانات الحالية (JSON):
الأشخاص: ${JSON.stringify(people)}
المجموعات: ${JSON.stringify(groups)}
إذا طلب المالك تنفيذ شي، استخدم الأدوات، وما راح تتنفذ إلا بعد موافقته. إذا سأل سؤال، جاوب من البيانات بدون أدوات.
لا تخترع أشخاص أو معرّفات غير موجودة.`;
  const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
  const messages = [...history.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.text || "").slice(0, 2000) })),
    { role: "user", content: String(body.message || "").slice(0, 2000) }];
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens: 800, system, tools: AI_TOOLS, messages }),
  });
  const data = parseJSON(await res.text(), {});
  if (!res.ok) throw new Error("المساعد: " + ((data.error && data.error.message) || res.status));
  let reply = "";
  const actions = [];
  for (const c of data.content || []) {
    if (c.type === "text") reply += c.text;
    if (c.type === "tool_use") {
      const p = people.find((x) => x.id === (c.input || {}).id);
      actions.push({ tool: c.name, input: c.input || {}, label: actionLabel(c.name, c.input || {}, p, groups) });
    }
  }
  return { reply: reply.trim(), actions };
}
function actionLabel(tool, i, p, groups) {
  const n = (p && p.name) || i.id || "";
  const days = (d) => (d ? d + " يوم" : "دائم");
  switch (tool) {
    case "approve": return `تفعيل ${n} (${days(i.days)})`;
    case "suspend": return `إيقاف ${n}`;
    case "enable": return `إعادة تفعيل ${n}`;
    case "delete": return `حذف ${n}`;
    case "set_expiry": return `مدة ${n}: ${days(i.days)}`;
    case "message": return `رسالة لـ ${n}: «${i.text}»`;
    case "message_all": return `رسالة للكل: «${i.text}»`;
    case "set_group": return `نقل ${n} إلى ${((groups.find((g) => g.id === i.group_id) || {}).name) || "بدون مجموعة"}`;
  }
  return tool;
}
async function runActions(env, h, actions) {
  const done = [];
  for (const a of (actions || []).slice(0, 20)) {
    const i = a.input || {};
    const id = String(i.id || "");
    const exp = (d) => (d ? Date.now() + d * DAY : null);
    switch (a.tool) {
      case "approve":
        await env.DB.prepare("UPDATE licenses SET status='active', expired=0, activated_at=COALESCE(activated_at,?), expires_at=?, warned_at=NULL WHERE id=?").bind(Date.now(), exp(i.days), id).run();
        await h.audit(env, "approve", await h.licName(env, id)); await h.silentRecheck(env, await h.tokensFor(env, id)); break;
      case "suspend":
        await env.DB.prepare("UPDATE licenses SET status='revoked' WHERE id=?").bind(id).run();
        await h.audit(env, "revoke", await h.licName(env, id)); await h.silentRecheck(env, await h.tokensFor(env, id)); break;
      case "enable":
        await env.DB.prepare("UPDATE licenses SET status='active', expired=0 WHERE id=?").bind(id).run();
        await h.audit(env, "enable", await h.licName(env, id)); await h.silentRecheck(env, await h.tokensFor(env, id)); break;
      case "delete":
        await env.DB.prepare("UPDATE licenses SET deleted_at=? WHERE id=?").bind(Date.now() - 30000, id).run();
        await h.audit(env, "delete", await h.licName(env, id)); await h.silentRecheck(env, await h.tokensFor(env, id)); await purgeDeleted(env, h); break;
      case "set_expiry":
        await env.DB.prepare("UPDATE licenses SET expires_at=?, warned_at=NULL WHERE id=?").bind(exp(i.days), id).run(); break;
      case "message":
        await deliver(env, h.meta, await tokensOf(env, [id]), { title: "AboFahad", body: String(i.text || "").slice(0, 200) }); break;
      case "message_all": {
        const { results } = await env.DB.prepare("SELECT id FROM licenses WHERE status='active' AND deleted_at IS NULL").all();
        await deliver(env, h.meta, await tokensOf(env, results.map((r) => r.id)), { title: "AboFahad", body: String(i.text || "").slice(0, 200) }); break;
      }
      case "set_group":
        await env.DB.prepare("UPDATE licenses SET group_id=NULLIF(?,'') WHERE id=?").bind(String(i.group_id || ""), id).run(); break;
      default: continue;
    }
    done.push(a.tool);
  }
  return done;
}

// ---------------------------------------------------------------- Passkey (Face ID)
// الخيارات العامة للدخول (قبل الجلسة)
export async function passkeyPublic(env, h, path, body, request) {
  const rpId = new URL(request.url).hostname;
  if (path === "/api/passkey/login/options") {
    const { results } = await env.DB.prepare("SELECT id FROM passkeys").all();
    if (!results.length) return json({ error: "ما فيه Face ID مسجّل" }, 404);
    const challenge = await newChallenge(env, h, "login");
    return json({ challenge, rpId, allow: results.map((r) => r.id) });
  }
  if (path === "/api/passkey/login/verify") {
    const ok = await verifyAssertion(env, h, body, rpId, "login", request);
    if (!ok) return json({ error: "فشل التحقق بـ Face ID" }, 401);
    return json({ token: await L.makeSession(await h.meta(env, "session_secret")) });
  }
  return null;
}
async function newChallenge(env, h, purpose) {
  const c = WA.b64url(crypto.getRandomValues(new Uint8Array(32)));
  await h.setMeta(env, "wa_" + purpose, JSON.stringify({ c, exp: Date.now() + 120000 }));
  return c;
}
async function takeChallenge(env, h, purpose) {
  const v = parseJSON(await h.meta(env, "wa_" + purpose), null);
  await h.setMeta(env, "wa_" + purpose, "");
  if (!v || v.exp < Date.now()) return null;
  return v.c;
}
async function verifyAssertion(env, h, body, rpId, purpose, request) {
  const challenge = await takeChallenge(env, h, purpose);
  if (!challenge || !body || !body.id) return false;
  const pk = await env.DB.prepare("SELECT * FROM passkeys WHERE id=?").bind(String(body.id)).first();
  if (!pk) return false;
  const origin = new URL(request.url).origin;
  const r = await WA.verifyAssertion({
    publicJwk: JSON.parse(pk.public_jwk), challenge, rpId, origin,
    clientDataJSON: body.clientDataJSON, authenticatorData: body.authenticatorData, signature: body.signature,
  });
  if (!r.ok) return false;
  await env.DB.prepare("UPDATE passkeys SET sign_count=? WHERE id=?").bind(r.signCount || 0, pk.id).run();
  return true;
}
// التأكيد قبل الأشياء الخطيرة: إذا فيه Face ID مسجّل لازم ترويسة تأكيد صالحة
export async function requireConfirm(env, h, request) {
  const any = await env.DB.prepare("SELECT 1 AS x FROM passkeys LIMIT 1").first();
  if (!any) return true;
  const tok = request.headers.get("x-confirm") || "";
  const v = parseJSON(await h.meta(env, "wa_confirm_ok"), null);
  if (!v || !tok || v.t !== tok || v.exp < Date.now()) return false;
  // التأكيد لعملية وحدة بس
  await h.setMeta(env, "wa_confirm_ok", "");
  return true;
}
// مفاتيح سرية في جدول الإعدادات: ما تنحفظ في النسخة الاحتياطية ولا تنكتب منها
const SECRET_META = (k) => /^(session_secret|totp_secret|totp_pending|private_jwk|pw_salt|pw_hash|wa_)/.test(String(k || ""));
// معلومات الجهاز من التطبيق: نقص كل قيمة بدل ما نقص النص كامل ويخرب
function trimObj(o) {
  const out = {};
  for (const [k, v] of Object.entries(o).slice(0, 25)) {
    const key = String(k).slice(0, 40);
    if (v == null || typeof v === "boolean" || typeof v === "number") out[key] = v;
    else if (typeof v === "string") out[key] = v.slice(0, 120);
    else out[key] = String(JSON.stringify(v)).slice(0, 120);
  }
  return out;
}

// ---------------------------------------------------------------- طلبات المالك
export async function ownerApi(env, h, request, url, body) {
  const path = url.pathname;
  const M = request.method;
  const now = Date.now();

  // ---- الإعدادات (الهدوء، أقل إصدار، ما الجديد)
  if (path === "/api/settings" && M === "GET") return json(await getSettings(env, h.meta));
  if (path === "/api/settings" && M === "POST") {
    const cur = await getSettings(env, h.meta);
    const next = { ...cur };
    if (body.quiet) next.quiet = {
      on: !!body.quiet.on,
      start: /^\d{1,2}:\d{2}$/.test(body.quiet.start || "") ? body.quiet.start : cur.quiet.start,
      end: /^\d{1,2}:\d{2}$/.test(body.quiet.end || "") ? body.quiet.end : cur.quiet.end,
    };
    if (typeof body.minVersion === "string") next.minVersion = body.minVersion.trim().slice(0, 20);
    if (typeof body.tfFollow === "boolean") next.tfFollow = body.tfFollow;
    if (typeof body.autoActivate === "boolean") next.autoActivate = body.autoActivate;
    if (typeof body.ownerName === "string") next.ownerName = body.ownerName.trim().slice(0, 30);
    if (body.autoDays !== undefined) next.autoDays = Math.max(0, Math.min(3650, parseInt(body.autoDays, 10) || 0));
    if (body.whatsNew) next.whatsNew = { version: String(body.whatsNew.version || "").trim().slice(0, 20), text: String(body.whatsNew.text || "").trim().slice(0, 600) };
    await h.setMeta(env, "settings", JSON.stringify(next));
    // تحديث فوري للتطبيقات (إجبار التحديث/ما الجديد)
    if (body.minVersion !== undefined || body.whatsNew) {
      const { results } = await env.DB.prepare("SELECT id FROM licenses WHERE status='active' AND deleted_at IS NULL").all();
      await h.silentRecheck(env, await tokensOf(env, results.map((r) => r.id)));
    }
    await h.audit(env, "settings", "");
    return json(next);
  }

  // ---- تعديل حساب: الاسم، المجموعة، المدة، الإيميل
  if (path === "/api/license/update" && M === "POST") {
    const id = String(body.id || "");
    const lic = await env.DB.prepare("SELECT * FROM licenses WHERE id=?").bind(id).first();
    if (!lic) return json({ error: "غير موجود" }, 404);
    if (body.name !== undefined) await env.DB.prepare("UPDATE licenses SET name=? WHERE id=?").bind(String(body.name).trim().slice(0, 40), id).run();
    if (body.group_id !== undefined) await env.DB.prepare("UPDATE licenses SET group_id=NULLIF(?,'') WHERE id=?").bind(String(body.group_id || ""), id).run();
    if (body.expires_at !== undefined) {
      const exp = body.expires_at ? Number(body.expires_at) : null;
      await env.DB.prepare("UPDATE licenses SET expires_at=?, warned_at=NULL WHERE id=?").bind(exp, id).run();
      // مدة جديدة لحساب انتهى ← يرجع يشتغل
      if (lic.expired && (!exp || exp > now)) {
        await env.DB.prepare("UPDATE licenses SET status='active', expired=0 WHERE id=?").bind(id).run();
        await h.silentRecheck(env, await h.tokensFor(env, id));
      }
    }
    if (body.email !== undefined) await env.DB.prepare("UPDATE licenses SET email=NULLIF(?,'') WHERE id=?").bind(String(body.email || "").trim().toLowerCase(), id).run();
    return json({ ok: true });
  }

  // ---- التراجع عن حذف/رفض (خلال ثواني)
  if (path === "/api/undo-delete" && M === "POST") {
    const id = String(body.id || "");
    const r = await env.DB.prepare("UPDATE licenses SET deleted_at=NULL WHERE id=? AND deleted_at IS NOT NULL").bind(id).run();
    if (!r.meta || !r.meta.changes) return json({ error: "انتهى وقت التراجع" }, 410);
    await h.audit(env, "undo", await h.licName(env, id));
    await h.silentRecheck(env, await h.tokensFor(env, id));
    return json({ ok: true });
  }

  // ---- المجموعات
  if (path === "/api/groups" && M === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM groups ORDER BY created_at").all();
    return json({ groups: results.map((g) => ({ ...g, features: parseJSON(g.features, {}) })) });
  }
  if (path === "/api/groups" && M === "POST") {
    const id = body.id ? String(body.id) : uid();
    const name = String(body.name || "").trim().slice(0, 30);
    if (!name) return json({ error: "اكتب اسم المجموعة" }, 400);
    const color = ["mint", "gold", "red", "blue", "violet"].includes(body.color) ? body.color : "mint";
    const features = JSON.stringify({ autoRead: body.features ? body.features.autoRead !== false : true, beta: !!(body.features && body.features.beta) });
    await env.DB.prepare("INSERT INTO groups(id,name,color,features,created_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,color=excluded.color,features=excluded.features")
      .bind(id, name, color, features, now).run();
    // المزايا تتغير ← نحدّث أجهزة المجموعة
    const { results } = await env.DB.prepare("SELECT id FROM licenses WHERE group_id=? AND deleted_at IS NULL").bind(id).all();
    await h.silentRecheck(env, await tokensOf(env, results.map((r) => r.id)));
    return json({ ok: true, id });
  }
  if (path === "/api/groups" && M === "DELETE") {
    const id = String(body.id || "");
    await env.DB.prepare("UPDATE licenses SET group_id=NULL WHERE group_id=?").bind(id).run();
    await env.DB.prepare("DELETE FROM groups WHERE id=?").bind(id).run();
    return json({ ok: true });
  }
  // إشعار لمجموعة
  if (path === "/api/push/group" && M === "POST") {
    if (!Push.pushConfigured(env)) return json({ error: "إعدادات APNs ناقصة" }, 400);
    const text = String(body.body || "").trim();
    if (!text) return json({ error: "اكتب نص الإشعار" }, 400);
    const { results } = await env.DB.prepare("SELECT id FROM licenses WHERE group_id=? AND status='active' AND deleted_at IS NULL").bind(String(body.group || "")).all();
    const r = await deliver(env, h.meta, await tokensOf(env, results.map((x) => x.id)), { title: "AboFahad", body: text });
    return json({ ok: true, ...r });
  }

  // ---- القواعد
  if (path === "/api/rules" && M === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM rules ORDER BY created_at").all();
    return json({ rules: results });
  }
  if (path === "/api/rules" && M === "POST") {
    const kind = RULE_KINDS.includes(body.kind) ? body.kind : null;
    const action = RULE_ACTIONS.includes(body.action) ? body.action : null;
    if (!kind || !action) return json({ error: "قاعدة غير صحيحة" }, 400);
    const id = body.id ? String(body.id) : uid();
    await env.DB.prepare("INSERT INTO rules(id,kind,days,action,enabled,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,days=excluded.days,action=excluded.action,enabled=excluded.enabled")
      .bind(id, kind, Math.max(1, Math.min(365, parseInt(body.days, 10) || 7)), action, body.enabled === false ? 0 : 1, now).run();
    return json({ ok: true, id });
  }
  if (path === "/api/rules" && M === "DELETE") {
    await env.DB.prepare("DELETE FROM rules WHERE id=?").bind(String(body.id || "")).run();
    await env.DB.prepare("DELETE FROM rule_hits WHERE rule_id=?").bind(String(body.id || "")).run();
    return json({ ok: true });
  }

  // ---- نقل الحساب لجوال جديد: الطلب الجديد ياخذ بيانات الحساب القديم
  if (path === "/api/transfer" && M === "POST") {
    const from = await env.DB.prepare("SELECT * FROM licenses WHERE id=?").bind(String(body.from || "")).first();
    const to = await env.DB.prepare("SELECT * FROM licenses WHERE id=?").bind(String(body.to || "")).first();
    if (!from || !to || from.id === to.id) return json({ error: "اختيار غير صحيح" }, 400);
    await env.DB.prepare(
      "UPDATE licenses SET name=?, status='active', activated_at=COALESCE(?,activated_at,?), expires_at=?, group_id=?, email=?, note=?, welcomed=1 WHERE id=?"
    ).bind(from.name || to.name, from.activated_at, now, from.expires_at, from.group_id, from.email, from.note || "", to.id).run();
    const oldTokens = await h.tokensFor(env, from.id);
    await env.DB.prepare("DELETE FROM licenses WHERE id=?").bind(from.id).run();
    // يبقى رقمه نفسه (ABF00x)
    if (from.seq) await env.DB.prepare("UPDATE licenses SET seq=? WHERE id=?").bind(from.seq, to.id).run();
    await env.DB.prepare("UPDATE tf_invites SET license_id=? WHERE license_id=?").bind(to.id, from.id).run();
    await h.dropTokens(env, oldTokens);
    if ((await h.meta(env, "notify_license")) === from.id) await h.setMeta(env, "notify_license", to.id);
    await h.audit(env, "transfer", from.name);
    await h.silentRecheck(env, await h.tokensFor(env, to.id));
    return json({ ok: true });
  }

  // ---- الدعم عن بعد
  if (path === "/api/support" && M === "POST") {
    const cmd = ["resync", "logout_chatgpt", "clear_cache"].includes(body.cmd) ? body.cmd : null;
    if (!cmd) return json({ error: "أمر غير معروف" }, 400);
    const id = uid();
    await env.DB.prepare("INSERT INTO support_cmds(id,license_id,cmd,created_at) VALUES(?,?,?,?)").bind(id, String(body.id || ""), cmd, now).run();
    await h.silentRecheck(env, await h.tokensFor(env, String(body.id || "")));
    await h.audit(env, "support_" + cmd, await h.licName(env, String(body.id || "")));
    return json({ ok: true, cmdId: id });
  }
  if (path === "/api/support" && M === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM support_cmds WHERE license_id=? ORDER BY created_at DESC LIMIT 5")
      .bind(url.searchParams.get("id") || "").all();
    return json({ cmds: results });
  }

  // ---- الأعطال
  if (path === "/api/issues" && M === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT i.*, l.name FROM issues i LEFT JOIN licenses l ON l.id=i.license_id ORDER BY i.ts DESC LIMIT 60"
    ).all();
    return json({ issues: results });
  }

  // ---- النسخة الاحتياطية
  if (path === "/api/backup" && M === "GET") {
    if (!(await requireConfirm(env, h, request))) return json({ error: "تأكيد Face ID مطلوب", needConfirm: true }, 403);
    const tables = ["meta", "licenses", "push_tokens", "audit_log", "groups", "rules", "passkeys", "tf_invites", "invite_requests", "blocked_devices", "issues"];
    const out = { app: "AboFahad", version: 2, created_at: now, tables: {} };
    for (const t of tables) {
      try { out.tables[t] = (await env.DB.prepare(`SELECT * FROM ${t}`).all()).results; } catch { out.tables[t] = []; }
    }
    // الأسرار ما تطلع في الملف: اللي يحصله ما يقدر يدخل لوحتك
    out.tables.meta = (out.tables.meta || []).filter((r) => !SECRET_META(r.key));
    await h.audit(env, "backup", "");
    return json(out, 200, { "content-disposition": `attachment; filename="abofahad-backup-${new Date(now).toISOString().slice(0, 10)}.json"` });
  }
  if (path === "/api/restore" && M === "POST") {
    if (!(await requireConfirm(env, h, request))) return json({ error: "تأكيد Face ID مطلوب", needConfirm: true }, 403);
    const data = body.backup;
    if (!data || data.app !== "AboFahad" || !data.tables) return json({ error: "ملف غير صحيح" }, 400);
    const allowed = { licenses: 1, push_tokens: 1, audit_log: 1, groups: 1, rules: 1, tf_invites: 1, meta: 1, passkeys: 1, invite_requests: 1, blocked_devices: 1, issues: 1 };
    let rows = 0;
    for (const [t, list] of Object.entries(data.tables)) {
      if (!allowed[t] || !Array.isArray(list)) continue;
      // الإعدادات تندمج وما تنمسح، والأسرار الحالية تبقى زي ما هي
      if (t === "meta") {
        for (const r of list) {
          if (!r || SECRET_META(r.key)) continue;
          await env.DB.prepare("INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(r.key), r.value == null ? null : String(r.value)).run();
          rows++;
        }
        continue;
      }
      await env.DB.prepare(`DELETE FROM ${t}`).run();
      for (const r of list) {
        const cols = Object.keys(r).filter((c) => /^[a-z_]+$/.test(c));
        if (!cols.length) continue;
        await env.DB.prepare(`INSERT OR REPLACE INTO ${t}(${cols.join(",")}) VALUES(${cols.map(() => "?").join(",")})`)
          .bind(...cols.map((c) => r[c])).run();
        rows++;
      }
    }
    await h.audit(env, "restore", "");
    return json({ ok: true, rows });
  }

  // ---- TestFlight
  if (path === "/api/tf/status" && M === "GET") return json(await tfStatus(env));
  if (path === "/api/tf/invite" && M === "POST") {
    if (!tfConfigured(env)) return json({ error: "ربط TestFlight غير مُعدّ في الخادم" }, 400);
    const r = await tfInvite(env, { email: body.email, first: body.first, last: body.last, licenseId: body.licenseId });
    await h.audit(env, "tf_invite", body.first || body.email);
    return json({ ok: true, ...r });
  }
  if (path === "/api/tf/remove" && M === "POST") {
    const email = String(body.email || "").toLowerCase();
    try { await tfRemove(env, email); }
    catch (e) { await h.audit(env, "tf_remove_fail", email); return json({ error: e.message }, 502); }
    await env.DB.prepare("UPDATE licenses SET email=NULL WHERE email=?").bind(email).run();
    await h.audit(env, "tf_remove", email);
    return json({ ok: true });
  }
  if (path === "/api/tf/resend" && M === "POST") {
    if (!tfConfigured(env)) return json({ error: "ربط TestFlight غير مُعدّ في الخادم" }, 400);
    const r = await tfResend(env, String(body.email || "").toLowerCase());
    await h.audit(env, "tf_resend", body.email);
    return json({ ok: true, ...r });
  }
  if (path === "/api/tf/pause" && M === "POST") {
    if (!tfConfigured(env)) return json({ error: "ربط TestFlight غير مُعدّ في الخادم" }, 400);
    await tfPause(env, String(body.email || "").toLowerCase(), !!body.pause);
    await h.audit(env, body.pause ? "tf_pause" : "tf_resume", body.email);
    return json({ ok: true });
  }
  if (path === "/api/tf/update" && M === "POST") {
    const email = String(body.email || "").toLowerCase();
    if (tfConfigured(env)) { try { await tfAdopt(env, email, body.first, body.last); } catch {} }
    const inv = await env.DB.prepare("SELECT * FROM tf_invites WHERE email=?").bind(email).first();
    if (!inv) return json({ error: "غير موجود" }, 404);
    const first = body.first !== undefined ? String(body.first).trim().slice(0, 40) : inv.first;
    const last = body.last !== undefined ? String(body.last).trim().slice(0, 40) : inv.last;
    const lic = body.licenseId !== undefined ? (String(body.licenseId || "") || null) : inv.license_id;
    await env.DB.prepare("UPDATE tf_invites SET first=?, last=?, license_id=?, updated_at=? WHERE email=?").bind(first, last, lic, Date.now(), email).run();
    if (body.licenseId !== undefined) {
      await env.DB.prepare("UPDATE licenses SET email=NULL WHERE email=?").bind(email).run();
      if (lic) await env.DB.prepare("UPDATE licenses SET email=? WHERE id=?").bind(email, lic).run();
    }
    return json({ ok: true });
  }

  // ---- Codemagic
  if (path === "/api/build/status" && M === "GET") {
    if (!cmConfigured(env)) return json({ configured: false });
    try { return json(await buildStatus(env, h)); } catch (e) { return json({ configured: true, error: e.message }); }
  }
  if (path === "/api/build/start" && M === "POST") {
    if (!cmConfigured(env)) return json({ error: "ربط Codemagic غير مُعدّ في الخادم" }, 400);
    return json(await buildStart(env, h));
  }

  // ---- المساعد الذكي
  if (path === "/api/assistant" && M === "POST") {
    if (!aiConfigured(env)) return json({ error: "المساعد يحتاج مفتاح ANTHROPIC_API_KEY في الخادم" }, 400);
    return json(await assistant(env, h, body));
  }
  if (path === "/api/assistant/run" && M === "POST") {
    if ((body.actions || []).some((a) => a.tool === "delete") && !(await requireConfirm(env, h, request)))
      return json({ error: "تأكيد Face ID مطلوب", needConfirm: true }, 403);
    return json({ ok: true, done: await runActions(env, h, body.actions) });
  }

  // ---- Passkey: التسجيل والتأكيد والحذف
  const rpId = url.hostname;
  if (path === "/api/passkey/status" && M === "GET") {
    const { results } = await env.DB.prepare("SELECT id,name,created_at FROM passkeys ORDER BY created_at").all();
    return json({ passkeys: results });
  }
  if (path === "/api/passkey/register/options" && M === "POST") {
    const challenge = await newChallenge(env, h, "register");
    const { results } = await env.DB.prepare("SELECT id FROM passkeys").all();
    return json({ challenge, rpId, userId: WA.b64url(new TextEncoder().encode("abofahad-owner")), exclude: results.map((r) => r.id) });
  }
  if (path === "/api/passkey/register/verify" && M === "POST") {
    const challenge = await takeChallenge(env, h, "register");
    if (!challenge) return json({ error: "انتهت المهلة، جرّب مرة ثانية" }, 400);
    const r = await WA.verifyRegistration({
      challenge, rpId, origin: url.origin, clientDataJSON: body.clientDataJSON, attestationObject: body.attestationObject,
    });
    if (!r.ok) return json({ error: "تعذّر تسجيل Face ID: " + r.error }, 400);
    await env.DB.prepare("INSERT OR REPLACE INTO passkeys(id,public_jwk,sign_count,name,created_at) VALUES(?,?,?,?,?)")
      .bind(r.credentialId, JSON.stringify(r.publicJwk), r.signCount || 0, String(body.name || "جهازي").slice(0, 30), now).run();
    await h.audit(env, "passkey_add", "");
    return json({ ok: true });
  }
  if (path === "/api/passkey/confirm/options" && M === "POST") {
    const { results } = await env.DB.prepare("SELECT id FROM passkeys").all();
    if (!results.length) return json({ none: true });
    return json({ challenge: await newChallenge(env, h, "confirm"), rpId, allow: results.map((r) => r.id) });
  }
  if (path === "/api/passkey/confirm/verify" && M === "POST") {
    const ok = await verifyAssertion(env, h, body, rpId, "confirm", request);
    if (!ok) return json({ error: "فشل التحقق بـ Face ID" }, 401);
    const t = WA.b64url(crypto.getRandomValues(new Uint8Array(18)));
    await h.setMeta(env, "wa_confirm_ok", JSON.stringify({ t, exp: Date.now() + 90000 }));
    return json({ confirm: t });
  }
  if (path === "/api/passkey" && M === "DELETE") {
    if (!(await requireConfirm(env, h, request))) return json({ error: "تأكيد Face ID مطلوب", needConfirm: true }, 403);
    await env.DB.prepare("DELETE FROM passkeys WHERE id=?").bind(String(body.id || "")).run();
    await h.audit(env, "passkey_del", "");
    return json({ ok: true });
  }

  // ---- معلومات إضافية للوحة (تنبيهات + مجموعات + إعدادات + حالة الربط)
  if (path === "/api/extras" && M === "GET") {
    const { results: lics } = await env.DB.prepare("SELECT * FROM licenses WHERE deleted_at IS NULL").all();
    const { results: groups } = await env.DB.prepare("SELECT * FROM groups ORDER BY created_at").all();
    const pk = await env.DB.prepare("SELECT COUNT(*) AS n FROM passkeys").first();
    return json({
      alerts: await smartAlerts(env, h.meta, lics),
      groups: groups.map((g) => ({ ...g, features: parseJSON(g.features, {}) })),
      settings: await getSettings(env, h.meta),
      integrations: { testflight: tfConfigured(env), codemagic: cmConfigured(env), assistant: aiConfigured(env) },
      passkeys: (pk && pk.n) || 0,
      quietNow: inQuiet(await getSettings(env, h.meta)),
      week: await weekActivity(env),
      month: await weekActivity(env, 30),
    });
  }

  return null;
}


// ---------------------------------------------------------------- طلبات الدعوة من الموقع
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// تاريخ نسخة صفحة الخصوصية والشروط: غيّره كل ما تغيّرت الصفحة
export const POLICY_VER = "2026-12-18";
// عام: نموذج «طلب دعوة» في الموقع
export async function inviteRequest(env, h, request, body) {
  const en = body.lang === "en";
  // الاسم الأول واسم العائلة منفصلين (Apple تطلب الاثنين)، والقديم يرسل name بس
  let first = String(body.first || "").trim().slice(0, 30), last = String(body.last || "").trim().slice(0, 30);
  if (!first && body.name) { const p = String(body.name).trim().split(/\s+/); first = p[0].slice(0, 30); last = p.slice(1).join(" ").slice(0, 30); }
  const name = (first + " " + last).trim().slice(0, 60);
  const email = String(body.email || "").trim().toLowerCase().slice(0, 120);
  if (!first) return json({ error: en ? "Please enter your first name" : "يرجى كتابة الاسم الأول" }, 400);
  if (body.first !== undefined && !last) return json({ error: en ? "Please enter your last name" : "يرجى كتابة اسم العائلة" }, 400);
  if (!EMAIL_RE.test(email)) return json({ error: en ? "Please enter a valid email" : "يرجى كتابة بريد إلكتروني صحيح" }, 400);
  if (body.consent !== true) return json({ error: en ? "Please agree to the Privacy Policy and Terms" : "يرجى الموافقة على سياسة الخصوصية والشروط" }, 400);
  const ip = request.headers.get("cf-connecting-ip") || "";
  const old = await env.DB.prepare("SELECT id,status FROM invite_requests WHERE email=?").bind(email).first();
  if (old) return json({ ok: true, status: "pending" }); // نفس الإيميل: ما نكرر، وما نكشف حالة طلبه
  // ٣ طلبات بالساعة من نفس الشبكة
  const key = "invite:" + ip;
  if ((await h.countEvents(env, key, 3600000)) >= 3) return json({ error: en ? "Too many requests, try again in an hour" : "طلبات كثيرة، حاول بعد ساعة" }, 429);
  await h.addEvent(env, key);
  const now = Date.now(), rid = uid();
  await env.DB.prepare("INSERT INTO invite_requests(id,name,first,last,email,ip,status,created_at,consent_at,policy_ver) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .bind(rid, name, first, last, email, ip, "pending", now, now, POLICY_VER).run();
  const owner = await h.meta(env, "notify_license");
  if (owner && Push.pushConfigured(env))
    await deliver(env, h.meta, await tokensOf(env, [owner]), { title: "طلب دعوة جديد", body: `${name} يطلب دعوة لتطبيق AboFahad` });
  return json({ ok: true, status: "pending", id: rid });
}

// بدون إيميل: TestFlight نفسه هو الحماية (ما يثبّت التطبيق إلا اللي وافقت عليه)
// نربط الجوال بالدعوة الوحيدة اللي وافقت عليها وما انربطت، ونفعّله إذا التفعيل التلقائي شغّال
export async function unlinkedInvites(env) {
  const { results: a } = await env.DB.prepare(
    "SELECT i.email, i.name, i.first, i.last, i.decided_at AS ts, 'site' AS src FROM invite_requests i " +
    "WHERE i.status='approved' AND (i.license_id IS NULL OR i.license_id='') AND NOT EXISTS (SELECT 1 FROM licenses l WHERE l.email=i.email AND l.deleted_at IS NULL) " +
    // لازم تكون دعوته لسه موجودة في TestFlight (لو انحذف من Apple ما يعتبر)
    "AND EXISTS (SELECT 1 FROM tf_invites t WHERE t.email=i.email)"
  ).all();
  const { results: b } = await env.DB.prepare(
    "SELECT t.email, TRIM(COALESCE(t.first,'') || ' ' || COALESCE(t.last,'')) AS name, t.first, t.last, t.updated_at AS ts, 'tf' AS src FROM tf_invites t " +
    "WHERE (t.license_id IS NULL OR t.license_id='') AND t.remove_error IS NULL AND NOT EXISTS (SELECT 1 FROM licenses l WHERE l.email=t.email AND l.deleted_at IS NULL)"
  ).all();
  const seen = new Set(), out = [];
  for (const r of [...a, ...b]) { if (!r.email || seen.has(r.email)) continue; seen.add(r.email); out.push(r); }
  out.sort((x, y) => (y.ts || 0) - (x.ts || 0));
  return out;
}
// هل ثبّت صاحب الإيميل التطبيق فعلاً؟ نسأل Apple مباشرة
async function appleInstalled(env, email) {
  try {
    const t = await asc(env, "GET", `/v1/betaTesters?filter[email]=${encodeURIComponent(email)}&limit=5`);
    const st = ((t.data || []).map((x) => String((x.attributes && x.attributes.state) || "").toUpperCase()));
    if (st.includes("INSTALLED")) {
      await env.DB.prepare("UPDATE tf_invites SET state='installed', updated_at=? WHERE email=?").bind(Date.now(), email).run();
      return true;
    }
  } catch (e) { console.error("appleInstalled", email, e.message); }
  return false;
}
// الجوال الجديد ينربط بالدعوة بس إذا Apple تقول إن صاحبها ثبّت التطبيق، وهو الوحيد اللي ثبّت وما انربط
export async function matchDevice(env, h, licId, device) {
  const blocked = device ? await env.DB.prepare("SELECT device FROM blocked_devices WHERE device=?").bind(device).first() : null;
  const cands = await unlinkedInvites(env);
  let pick = null;
  if (tfConfigured(env)) {
    const inst = [];
    for (const c of cands.slice(0, 8)) if (await appleInstalled(env, c.email)) inst.push(c);
    if (inst.length === 1) pick = inst[0];
  } else if (cands.length === 1) pick = cands[0];
  if (pick) {
    const m = await matchInvite(env, h, licId, pick.email, !!blocked);
    if (m) return { ...m, linked: true };
  }
  const settings = await getSettings(env, h.meta);
  await env.DB.prepare("UPDATE licenses SET name=? WHERE id=? AND (name IS NULL OR name='')").bind("مستخدم جديد", licId).run();
  // بدون دعوة: يبقى بانتظار موافقتك دائماً، لأن رابط الطلب مفتوح على الإنترنت
  void settings; void blocked;
  return { matched: false, name: "مستخدم جديد", activated: false };
}
// ربط يدوي من صفحة المستخدم: تختار الدعوة، ينحط الاسم والإيميل
export async function linkInvite(env, h, licId, email) {
  email = String(email || "").trim().toLowerCase();
  const inv = await env.DB.prepare("SELECT name FROM invite_requests WHERE email=?").bind(email).first();
  const tf = await env.DB.prepare("SELECT first,last FROM tf_invites WHERE email=?").bind(email).first();
  if (!inv && !tf) throw new Error("ما لقيت الدعوة");
  const name = (inv && inv.name) || [tf.first, tf.last].filter(Boolean).join(" ");
  await env.DB.prepare("UPDATE licenses SET email=NULL WHERE email=? AND id<>?").bind(email, licId).run();
  await env.DB.prepare("UPDATE licenses SET email=?, name=COALESCE(NULLIF(?,''),name) WHERE id=?").bind(email, name, licId).run();
  await env.DB.prepare("UPDATE invite_requests SET license_id=? WHERE email=?").bind(licId, email).run();
  await env.DB.prepare("UPDATE tf_invites SET license_id=? WHERE email=?").bind(licId, email).run();
  await h.audit(env, "link_invite", name || email);
  return { name };
}

// تفعيل بالإيميل: إذا الإيميل لدعوة وافقت عليها ← يتفعّل تلقائياً
export async function matchInvite(env, h, licId, email, noAuto) {
  email = String(email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return null;
  await env.DB.prepare("UPDATE licenses SET email=? WHERE id=?").bind(email, licId).run();
  const inv = await env.DB.prepare("SELECT * FROM invite_requests WHERE email=? AND status='approved'").bind(email).first();
  const tf = await env.DB.prepare("SELECT first,last FROM tf_invites WHERE email=?").bind(email).first();
  if (!inv && !tf) return null;
  const name = (inv && inv.name) || (tf && [tf.first, tf.last].filter(Boolean).join(" ")) || "";
  if (name) await env.DB.prepare("UPDATE licenses SET name=? WHERE id=?").bind(name, licId).run();
  if (inv) await env.DB.prepare("UPDATE invite_requests SET license_id=? WHERE id=?").bind(licId, inv.id).run();
  await env.DB.prepare("UPDATE tf_invites SET license_id=? WHERE email=? AND license_id IS NULL").bind(licId, email).run();
  const settings = await getSettings(env, h.meta);
  // نفس الإيميل مفعّل على جهاز ثاني ← قرارك أنت
  const other = await env.DB.prepare("SELECT id FROM licenses WHERE email=? AND id<>? AND status='active' AND deleted_at IS NULL").bind(email, licId).first();
  if (!settings.autoActivate || other || noAuto) return { matched: true, name, activated: false };
  const now = Date.now(), days = settings.autoDays || 0;
  await env.DB.prepare("UPDATE licenses SET status='active', activated_at=COALESCE(activated_at,?), expires_at=?, expired=0, warned_at=NULL WHERE id=?")
    .bind(now, days ? now + days * DAY : null, licId).run();
  await h.audit(env, "auto_activate", name || email);
  return { matched: true, name, activated: true };
}

export async function ownerInvites(env, h, request, url, body) {
  const path = url.pathname, M = request.method;
  if (path === "/api/invites/unlinked" && M === "GET") return json({ invites: await unlinkedInvites(env) });
  if (path === "/api/invites/all" && M === "GET") {
    // الدعوات الموجودة فعلاً: في TestFlight، أو مربوطة بمستخدم ما انحذف
    const { results: a } = await env.DB.prepare(
      "SELECT i.email,i.name,i.license_id FROM invite_requests i WHERE i.status='approved' AND (" +
      "EXISTS (SELECT 1 FROM tf_invites t WHERE t.email=i.email) OR EXISTS (SELECT 1 FROM licenses l WHERE l.id=i.license_id AND l.deleted_at IS NULL))"
    ).all();
    const { results: b } = await env.DB.prepare("SELECT email, TRIM(COALESCE(first,'') || ' ' || COALESCE(last,'')) AS name, license_id FROM tf_invites").all();
    const seen = new Set(), out = [];
    for (const r of [...a, ...b]) { if (!r.email || seen.has(r.email)) continue; seen.add(r.email); out.push(r); }
    return json({ invites: out });
  }
  // فك الربط: الجوال يرجع «مستخدم جديد» بانتظار التفعيل، والدعوة ترجع متاحة لصاحبها
  if (path === "/api/unlink-invite" && M === "POST") {
    const id = String(body.id || "");
    const lic = await env.DB.prepare("SELECT name,email FROM licenses WHERE id=?").bind(id).first();
    if (!lic) return json({ error: "ما لقيت المستخدم" }, 404);
    await env.DB.prepare("UPDATE invite_requests SET license_id=NULL WHERE license_id=?").bind(id).run();
    await env.DB.prepare("UPDATE tf_invites SET license_id=NULL WHERE license_id=?").bind(id).run();
    await env.DB.prepare("UPDATE licenses SET email=NULL, name='مستخدم جديد', status='pending' WHERE id=?").bind(id).run();
    await h.audit(env, "unlink_invite", lic.name || lic.email || "");
    return json({ ok: true });
  }
  if (path === "/api/link-invite" && M === "POST") {
    try { return json({ ok: true, ...(await linkInvite(env, h, String(body.id || ""), body.email)) }); }
    catch (e) { return json({ error: e.message }, 400); }
  }
  if (path === "/api/invites" && M === "GET") {
    const { results } = await env.DB.prepare("SELECT id,name,first,last,email,status,created_at,decided_at,license_id,consent_at,policy_ver FROM invite_requests ORDER BY created_at DESC LIMIT 200").all();
    return json({ invites: results });
  }
  if (path === "/api/invites/approve" && M === "POST") {
    const inv = await env.DB.prepare("SELECT * FROM invite_requests WHERE id=?").bind(String(body.id || "")).first();
    if (!inv) return json({ error: "غير موجود" }, 404);
    if (!tfConfigured(env)) return json({ error: "ربط TestFlight غير مُعدّ في الخادم" }, 400);
    const parts = String(inv.name || "").split(/\s+/);
    const first = inv.first || parts[0] || "AboFahad", last = inv.last || parts.slice(1).join(" ") || "AboFahad";
    await tfInvite(env, { email: inv.email, first, last });
    await env.DB.prepare("UPDATE invite_requests SET status='approved', decided_at=? WHERE id=?").bind(Date.now(), inv.id).run();
    await h.audit(env, "invite_ok", inv.name);
    return json({ ok: true });
  }
  if (path === "/api/invites/reject" && M === "POST") {
    const inv = await env.DB.prepare("SELECT name FROM invite_requests WHERE id=?").bind(String(body.id || "")).first();
    // نخلي الطلب مرفوض بدل ما نحذفه: صاحبه يشوف «لم تتم الموافقة» في الموقع، وما يقدر يطلب بنفس الإيميل مرة ثانية
    await env.DB.prepare("UPDATE invite_requests SET status='rejected', decided_at=? WHERE id=?").bind(Date.now(), String(body.id || "")).run();
    if (inv) await h.audit(env, "invite_no", inv.name);
    return json({ ok: true });
  }
  return null;
}

// عام: هل فيه Face ID مسجّل؟ (لإظهار الزر في صفحة الدخول)
export async function passkeyAvailable(env) {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM passkeys").first();
  return json({ available: !!(r && r.n) });
}
