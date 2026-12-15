// لوحة تحكم AECGPT — واجهة المالك
const $ = (id) => document.getElementById(id);
let TOKEN = localStorage.getItem("aecgpt_token") || "";
let LICENSES = [];
let FILTER = "all";
let QUERY = "";

// ---- نداء API ----
async function api(path, method = "GET", body) {
  const res = await fetch("/api" + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(TOKEN ? { authorization: "Bearer " + TOKEN } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && TOKEN) { logout(); throw new Error("انتهت الجلسة"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error([data.error, data.detail].filter(Boolean).join(" · ") || "خطأ في الخادم");
  return data;
}

// ---- إشعارات ----
function toast(msg, kind = "good") {
  const t = document.createElement("div");
  t.className = "toast " + kind;
  t.textContent = msg;
  $("toasts").appendChild(t);
  setTimeout(() => t.remove(), 2600);
}
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg || "تم النسخ"); }
  catch { toast("تعذّر النسخ، انسخه يدويًا", "bad"); }
}

// ---- التنقل بين الشاشات ----
function show(which) {
  ["setup", "pubkey-screen", "login", "app"].forEach((s) => $(s).classList.add("hidden"));
  $(which).classList.remove("hidden");
}
function showApp() { show("app"); load(); loadPushInfo(); }
async function showPubkey() {
  try {
    const { publicKey } = await api("/pubkey");
    $("pubkey-val").textContent = publicKey;
    show("pubkey-screen");
  } catch { toast("تعذّر جلب المفتاح", "bad"); }
}
function logout() {
  TOKEN = ""; localStorage.removeItem("aecgpt_token");
  show("login");
}

// ---- الإقلاع ----
(async function boot() {
  try {
    const { initialized } = await api("/status");
    if (!initialized) return show("setup");
    if (TOKEN) { try { await api("/licenses"); return showApp(); } catch {} }
    show("login");
  } catch {
    show("login");
    toast("تعذّر الوصول للخادم", "bad");
  }
})();

// ---- الإعداد ----
$("setup-btn").onclick = async () => {
  const pw = $("setup-pw").value, pw2 = $("setup-pw2").value;
  $("setup-err").textContent = "";
  if (pw.length < 8) return ($("setup-err").textContent = "كلمة المرور 8 أحرف على الأقل");
  if (pw !== pw2) return ($("setup-err").textContent = "كلمتا المرور غير متطابقتين");
  try {
    const r = await api("/setup", "POST", { password: pw });
    $("pubkey-val").textContent = r.publicKey;
    const login = await api("/login", "POST", { password: pw });
    TOKEN = login.token; localStorage.setItem("aecgpt_token", TOKEN);
    show("pubkey-screen");
  } catch (e) { $("setup-err").textContent = e.message; }
};

// ---- الدخول ----
$("login-btn").onclick = doLogin;
$("login-pw").onkeydown = (e) => { if (e.key === "Enter") doLogin(); };
$("login-2fa").onkeydown = (e) => { if (e.key === "Enter") doLogin(); };
async function doLogin() {
  $("login-err").textContent = "";
  const password = $("login-pw").value;
  const code = $("login-2fa").value.trim();
  try {
    // نرسل /login مباشرة (بدون رمي خطأ 401 للجلسة) لنقرأ need2fa
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password, code }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.need2fa) {
        $("login-2fa-field").classList.remove("hidden");
        $("login-2fa").focus();
      }
      $("login-err").textContent = data.error || "خطأ في الدخول";
      return;
    }
    TOKEN = data.token; localStorage.setItem("aecgpt_token", TOKEN);
    $("login-pw").value = ""; $("login-2fa").value = "";
    $("login-2fa-field").classList.add("hidden");
    showApp();
  } catch (e) { $("login-err").textContent = "تعذّر الوصول للخادم"; }
}

// ---- إشعار للجميع (APNs) — العنوان ثابت AECGPT ----
async function loadPushInfo() {
  try {
    const r = await api("/push/count");
    const el = $("push-status");
    if (!r.configured) {
      el.textContent = "⚠️ إعدادات APNs غير مكتملة في الخادم (المفتاح والمعرّفات). الإرسال لن يعمل حتى تُضاف.";
      el.style.color = "#e0a84e";
    } else {
      el.textContent = "الأجهزة المسجّلة للإشعارات: " + r.devices;
      el.style.color = "";
    }
  } catch {}
}
$("push-send").onclick = async () => {
  const body = $("push-body").value.trim();
  if (!body) return toast("اكتب نص الإشعار", "bad");
  $("push-send").disabled = true;
  try {
    const r = await api("/push/send", "POST", { body });
    toast(`أُرسل ✓ (${r.sent} جهاز)` + (r.failed ? ` · فشل ${r.failed}` : ""));
    $("push-body").value = "";
    loadPushInfo();
  } catch (e) { toast(e.message, "bad"); }
  finally { $("push-send").disabled = false; }
};

// ---- تحديد جهاز استقبال إشعارات الطلبات ----
async function setNotify(id) {
  try {
    const next = NOTIFY_ID === id ? "" : id;
    await api("/notify-target", "POST", { id: next });
    toast(next ? "بيوصلك إشعار عند كل طلب تفعيل على هذا الجهاز ✓" : "تم إلغاء إشعار الطلبات");
    load();
  } catch (e) { toast(e.message, "bad"); }
}

// ---- ذكّر صديقًا واحدًا بالتحديث ----
async function remind(id) {
  try {
    const r = await api("/push/one", "POST", { id });
    toast(r.devices ? `أُرسل التذكير ✓ (${r.sent} جهاز)` : "لا توجد أجهزة مسجّلة لهذا الصديق", r.devices ? "good" : "bad");
  } catch (e) { toast(e.message, "bad"); }
}

// ---- تحميل القائمة ----
let LATEST_VERSION = "";
let NOTIFY_ID = "";
async function load() {
  try {
    const { licenses, stats, notifyLicense } = await api("/licenses");
    LICENSES = licenses;
    NOTIFY_ID = notifyLicense || "";
    LATEST_VERSION = latestVersion(licenses);
    $("st-total").textContent = stats.total;
    $("st-active").textContent = stats.active;
    $("st-revoked").textContent = stats.revoked;
    $("st-pending").textContent = stats.pending || 0;
    renderRequests();
    render();
  } catch (e) { toast(e.message, "bad"); }
}

// أعلى إصدار مثبّت بين الأصدقاء = الأحدث (نعلّم ما دونه "قديم")
function latestVersion(list) {
  let best = "";
  for (const l of list) {
    if (l.version && cmpVer(l.version, best) > 0) best = l.version;
  }
  return best;
}
// مقارنة إصدارات بسيطة (1.3 مقابل 1.2.1)
function cmpVer(a, b) {
  const pa = String(a || "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

// ---- البحث والتصفية ----
$("q").oninput = (e) => { QUERY = e.target.value.trim(); render(); };
document.querySelectorAll(".chip").forEach((c) => {
  c.onclick = () => {
    document.querySelectorAll(".chip").forEach((x) => x.classList.remove("on"));
    c.classList.add("on");
    FILTER = c.dataset.f;
    render();
  };
});

// ---- طلبات التفعيل ----
function renderRequests() {
  const card = $("requests-card");
  const box = $("requests");
  const pending = LICENSES.filter((l) => l.status === "pending");
  if (!pending.length) { card.classList.add("hidden"); box.innerHTML = ""; return; }
  card.classList.remove("hidden");
  $("req-count").textContent = pending.length;
  box.innerHTML = pending.map(reqCard).join("");
}
function reqCard(l) {
  const when = l.issued_at ? relTime(l.issued_at) : "";
  return `<div class="lic">
    <div class="lic-main">
      <div class="lic-name">${esc(l.name) || "بدون اسم"}</div>
      <div class="lic-meta">
        <span class="dev" onclick="copyText('${l.device}','نُسخ رقم الجهاز')" title="نسخ">${l.device}</span>
        ${l.version ? `<span class="badge ver">v${esc(l.version)}</span>` : ""}
        <span>طلب ${when}</span>
      </div>
    </div>
    <div class="lic-actions">
      <button class="btn btn-sm btn-primary" onclick="approve('${l.id}')">تفعيل</button>
      <button class="btn btn-sm btn-ghost btn-danger" onclick="reject('${l.id}')">رفض</button>
    </div>
  </div>`;
}

function render() {
  const box = $("licenses");
  // الطلبات المعلّقة لها قسمها الخاص فوق
  let items = LICENSES.filter((l) => l.status !== "pending");
  items = items.filter((l) => FILTER === "all" || l.status === (FILTER === "active" ? "active" : "revoked"));
  if (QUERY) {
    const q = QUERY.toLowerCase();
    items = items.filter((l) =>
      (l.name || "").toLowerCase().includes(q) ||
      (l.device || "").toLowerCase().includes(q));
  }
  if (!items.length) {
    box.innerHTML = `<div class="empty">
      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M8 4v5"/></svg>
      <div>${LICENSES.length ? "لا نتائج مطابقة" : "لا أصدقاء بعد، تظهر طلبات التفعيل هنا"}</div>
    </div>`;
    return;
  }
  box.innerHTML = items.map(licCard).join("");
}

function licCard(l) {
  const active = l.status === "active";
  const seen = l.last_seen ? relTime(l.last_seen) : "—";
  const activated = l.activated_at
    ? `<span class="act">تفعّل: ${fmtDate(l.activated_at)}</span><span class="act">مفعّل منذ: ${duration(l.activated_at)}</span>`
    : `<span class="pending">لم يُفعّل بعد</span>`;
  // الإصدار: أخضر إن كان الأحدث، برتقالي "قديم" إن كان أقدم
  let verBadge = "";
  if (l.version) {
    const old = LATEST_VERSION && cmpVer(l.version, LATEST_VERSION) < 0;
    verBadge = old
      ? `<span class="badge old">v${esc(l.version)} قديم</span>`
      : `<span class="badge ver">v${esc(l.version)}</span>`;
  }
  const remindLink = active
    ? `<span class="remind" onclick="remind('${l.id}')">ذكّره بالتحديث</span>` : "";
  const isNotify = NOTIFY_ID === l.id;
  const notifyLink = active
    ? `<span class="notify ${isNotify ? "on" : ""}" onclick="setNotify('${l.id}')" title="استقبل إشعار طلبات التفعيل على هذا الجهاز">${isNotify ? "🔔 إشعار الطلبات" : "اجعله جهاز الإشعارات"}</span>` : "";
  return `<div class="lic ${active ? "" : "revoked"}">
    <div class="lic-main">
      <div class="lic-name">
        ${esc(l.name) || "بدون اسم"}
        <span class="badge ${active ? "active" : "revoked"}">${active ? "فعّال" : "موقوف"}</span>
        ${verBadge}
      </div>
      <div class="lic-meta">
        <span class="dev" onclick="copyText('${l.device}','نُسخ رقم الجهاز')" title="نسخ">${l.device}</span>
        ${activated}
        <span>آخر ظهور: ${seen}</span>
        ${remindLink}
        ${notifyLink}
      </div>
    </div>
    <div class="lic-actions">
      ${active
        ? `<button class="btn btn-sm btn-danger" onclick="setStatus('${l.id}','revoke')">إيقاف</button>`
        : `<button class="btn btn-sm" onclick="setStatus('${l.id}','enable')">تفعيل</button>`}
      <button class="btn btn-sm btn-ghost" onclick="editLic('${l.id}')">تعديل</button>
      <button class="btn btn-sm btn-ghost btn-danger" onclick="del('${l.id}')">حذف</button>
    </div>
  </div>`;
}

// ---- موافقة / رفض طلب ----
async function approve(id) {
  try {
    const r = await api("/approve", "POST", { id });
    toast(r.pushed ? "تم التفعيل وأُرسل الإشعار ✓" : "تم التفعيل ✓ (إشعار الترحيب يوصله أول ما يسجّل جهازه)");
    load();
  } catch (e) { toast(e.message, "bad"); }
}
function reject(id) {
  const l = LICENSES.find((x) => x.id === id);
  confirmModal(`رفض طلب "${esc(l && l.name) || (l && l.device)}"؟`,
    "يُحذف الطلب، ويقدر الصديق يرسل طلبًا جديدًا من نفس الجهاز.",
    async () => { try { await api("/reject", "POST", { id }); toast("رُفض الطلب"); load(); } catch (e) { toast(e.message, "bad"); } });
}

// ---- إجراءات ----
async function setStatus(id, action) {
  try { await api("/" + action, "POST", { id }); toast(action === "revoke" ? "أُوقف الوصول" : "أُعيد التفعيل"); load(); }
  catch (e) { toast(e.message, "bad"); }
}
function del(id) {
  const l = LICENSES.find((x) => x.id === id);
  confirmModal(`حذف "${esc(l && l.name) || l.device}"؟`,
    "يُحذف الحساب، ويقدر الصديق يرسل طلبًا جديدًا من نفس الجهاز.",
    async () => { try { await api("/license", "DELETE", { id }); toast("حُذف الحساب"); load(); } catch (e) { toast(e.message, "bad"); } });
}
function editLic(id) {
  const l = LICENSES.find((x) => x.id === id);
  modal(`<h3>تعديل الاسم</h3>
    <div class="field"><label>الاسم</label><input id="m-name" class="input" value="${esc(l.name) || ""}"></div>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
      <button class="btn btn-primary" id="m-save">حفظ</button>
    </div>`);
  $("m-save").onclick = async () => {
    try { await api("/rename", "POST", { id, name: $("m-name").value }); toast("حُفظ"); closeModal(); load(); }
    catch (e) { toast(e.message, "bad"); }
  };
}

// ---- نافذة منبثقة ----
function modal(html) {
  $("modal-root").innerHTML = `<div class="modal-bg" onclick="if(event.target===this)closeModal()"><div class="card card-pad modal">${html}</div></div>`;
}
function closeModal() { $("modal-root").innerHTML = ""; }
function confirmModal(title, body, onYes) {
  modal(`<h3>${title}</h3><p style="color:var(--muted);font-size:14px;line-height:1.6">${body}</p>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
      <button class="btn btn-danger" id="m-yes">تأكيد</button>
    </div>`);
  $("m-yes").onclick = () => { closeModal(); onYes(); };
}

// ---- أدوات ----
function esc(s) { return (s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function relTime(ms) {
  const d = Date.now() - ms, m = 60000, h = 3600000, day = 86400000;
  if (d < m) return "الآن";
  if (d < h) return Math.floor(d / m) + " د";
  if (d < day) return Math.floor(d / h) + " س";
  return Math.floor(d / day) + " يوم";
}
// تاريخ ووقت التفعيل بالعربي (أرقام إنجليزية)
function fmtDate(ms) {
  return new Date(ms).toLocaleString("ar-SA-u-ca-gregory-nu-latn", {
    day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit",
  });
}
// كم صار له مفعّل
function duration(ms) {
  const d = Math.max(0, Date.now() - ms), h = 3600000, day = 86400000;
  if (d < h) return Math.max(1, Math.floor(d / 60000)) + " دقيقة";
  if (d < day) return Math.floor(d / h) + " ساعة";
  const days = Math.floor(d / day);
  if (days < 30) return days + " يوم";
  const months = Math.floor(days / 30), rest = days % 30;
  return months + " شهر" + (rest ? " و" + rest + " يوم" : "");
}
// ---- التحقق بخطوتين ----
function qrDataURL(text) {
  try { const qr = qrcode(0, "M"); qr.addData(text); qr.make(); return qr.createDataURL(5, 8); }
  catch { return ""; }
}
async function openSecurity() {
  let st;
  try { st = await api("/2fa/status"); } catch (e) { return toast(e.message, "bad"); }
  if (st.enabled) {
    modal(`<h3>التحقق بخطوتين</h3>
      <p style="color:var(--muted);font-size:14px;line-height:1.7">الحالة: <b style="color:var(--teal,#2ec4b6)">مُفعّل ✓</b><br>لتعطيله أدخل الرمز الحالي من تطبيق المصادقة.</p>
      <div class="field"><input id="tf-code" class="input mono" inputmode="numeric" maxlength="6" placeholder="٦ أرقام" style="text-align:center"></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
        <button class="btn btn-danger" id="tf-disable">تعطيل</button>
      </div>
      <div id="tf-err" class="error"></div>`);
    $("tf-disable").onclick = async () => {
      $("tf-err").textContent = "";
      try { await api("/2fa/disable", "POST", { code: $("tf-code").value.trim() }); closeModal(); toast("أُلغي التحقق بخطوتين"); }
      catch (e) { $("tf-err").textContent = e.message; }
    };
    return;
  }
  let setup;
  try { setup = await api("/2fa/setup", "POST"); } catch (e) { return toast(e.message, "bad"); }
  const img = qrDataURL(setup.otpauth);
  modal(`<h3>تفعيل التحقق بخطوتين</h3>
    <p style="color:var(--muted);font-size:14px;line-height:1.7">افتح تطبيق مصادقة (Google Authenticator / Microsoft Authenticator)، امسح الرمز، ثم أدخل الرقم الظاهر.</p>
    ${img ? `<img src="${img}" alt="QR" style="width:188px;height:188px;display:block;margin:12px auto;border-radius:12px;background:#fff;padding:10px">` : ""}
    <div class="result"><div class="label">أو أدخل المفتاح يدوياً</div>
      <div class="code-box"><div class="val mono" style="font-size:13px">${setup.secret}</div>
      <button class="btn btn-sm" onclick="copyText('${setup.secret}','نُسخ المفتاح')">نسخ</button></div></div>
    <div class="field" style="margin-top:14px"><label>الرمز من التطبيق</label>
      <input id="tf-code" class="input mono" inputmode="numeric" maxlength="6" placeholder="٦ أرقام" style="text-align:center"></div>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
      <button class="btn btn-primary" id="tf-enable">تأكيد التفعيل</button>
    </div>
    <div id="tf-err" class="error"></div>`);
  $("tf-enable").onclick = async () => {
    $("tf-err").textContent = "";
    try { await api("/2fa/enable", "POST", { code: $("tf-code").value.trim() }); closeModal(); toast("تم تفعيل التحقق بخطوتين ✓"); }
    catch (e) { $("tf-err").textContent = e.message; }
  };
}

window.copyText = copyText; window.showApp = showApp; window.showPubkey = showPubkey;
window.logout = logout; window.setStatus = setStatus; window.resend = resend;
window.del = del; window.editLic = editLic; window.closeModal = closeModal;
window.openSecurity = openSecurity;
