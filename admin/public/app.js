// اسم الدخول الحيوي حسب الجهاز
window.BIO = (() => {
  const u = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/.test(u) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "Face ID";
  if (/Macintosh|Mac OS X/.test(u)) return "Touch ID";
  if (/Windows/.test(u)) return "Windows Hello";
  if (/Android/.test(u)) return "البصمة";
  return "مفتاح المرور";
})();
// لوحة تحكم AboFahad — واجهة المالك
const $ = (id) => document.getElementById(id);
let TOKEN = localStorage.getItem("abofahad_token") || "";
let LICENSES = [];
let FILTER = "all";
let QUERY = "";

// ---- الرسومات: أيقونات، المدارات، خطوط الكنتور، حلقة الإحصائيات ----
const ICONS = {
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z"/><path d="M9 12l2 2 4-4"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  bell: '<path d="M6 9.5a6 6 0 0 1 12 0v3.8l1.6 2.7H4.4L6 13.3z"/><path d="M10 19a2.2 2.2 0 0 0 4 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.4 3.6-5.2 6.5-5.2s5.5 1.8 6.5 5.2"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 15c1.6.8 2.6 2.4 3 5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  people: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M8 4v5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  pause: '<path d="M9 6v12M15 6v12"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  chev: '<path d="M15 6l-6 6 6 6"/>',
};
const icon = (name, cls = "") => `<svg class="ico ${cls}" viewBox="0 0 24 24">${ICONS[name] || ""}</svg>`;
const tile = (name, kind = "", size = "") => `<div class="tile ${kind} ${size}">${icon(name)}</div>`;

function orbitRings(size) {
  const c = size / 2, r1 = c - 2, r2 = c * 0.74, r3 = c * 0.5;
  return `<svg class="rings" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${c}" cy="${c}" r="${r1}" fill="none" stroke="rgba(95,224,192,.10)" stroke-dasharray="2 6"/>
    <circle cx="${c}" cy="${c}" r="${r2}" fill="none" stroke="rgba(95,224,192,.16)"/>
    <circle cx="${c}" cy="${c}" r="${r3}" fill="rgba(95,224,192,.05)" stroke="rgba(95,224,192,.24)"/>
    <circle cx="${c + r2 * 0.71}" cy="${c - r2 * 0.71}" r="5" fill="#5FE0C0"/>
    <circle cx="6" cy="${c + 18}" r="3" fill="rgba(95,224,192,.6)"/>
    <circle cx="${c - r3 * 0.6}" cy="${c + r3 * 0.8}" r="2.5" fill="#E2B76E"/>
  </svg>`;
}
function drawArt() {
  document.querySelectorAll(".orbit").forEach((o) => {
    const size = o.classList.contains("big") ? 260 : 220;
    const center = o.dataset.logo ? `<img class="orbit-logo" src="icon.png" alt="شعار AboFahad">` : tile(o.dataset.icon);
    o.innerHTML = orbitRings(size) + `<div class="center">${center}</div>`;
  });
  let lines = "";
  for (let i = 0; i < 18; i++) {
    const a = (0.04 + 0.01 * (i % 4)).toFixed(3);
    lines += `<path d="M${-80 + i * 26} -20 C ${260 + i * 22} ${170 + i * 16}, ${760 + i * 12} ${80 + i * 20}, 1520 ${260 + i * 18}" stroke="rgba(95,224,192,${a})"/>`;
  }
  $("contour-lines").innerHTML = lines;
}
drawArt();

// حلقة الإحصائيات: فعّال / طلبات / موقوف من الإجمالي
function drawRing(stats) {
  const total = stats.total || 0, r = 52, C = 2 * Math.PI * r;
  const parts = [[stats.active || 0, "#5FE0C0"], [stats.pending || 0, "#E2B76E"], [stats.revoked || 0, "#FF8A8F"]];
  let off = 0, arcs = "";
  if (total > 0) {
    for (const [n, col] of parts) {
      if (!n) continue;
      const len = Math.max(0.5, C * n / total - (n === total ? 0 : 4));
      arcs += `<circle cx="64" cy="64" r="${r}" fill="none" stroke="${col}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${len.toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 64 64)"/>`;
      off += C * n / total;
    }
  }
  $("ring").innerHTML = `<circle cx="64" cy="64" r="${r}" fill="none" stroke="#14241F" stroke-width="12"/>` + arcs;
}
const initial = (name) => (name || "").trim().charAt(0) || "؟";

// ---- نداء API ----
let CONFIRM = ""; // تأكيد Face ID قبل الأشياء الخطيرة
async function api(path, method = "GET", body, retried) {
  const res = await fetch("/api" + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(TOKEN ? { authorization: "Bearer " + TOKEN } : {}),
      ...(CONFIRM ? { "x-confirm": CONFIRM } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && TOKEN) { logout(); throw new Error("انتهت الجلسة"); }
  const data = await res.json().catch(() => ({}));
  // الخادم يبي Face ID: نطلبه ونعيد المحاولة مرة وحدة
  if (res.status === 403 && data.needConfirm && !retried && window.faceConfirm) {
    CONFIRM = await window.faceConfirm();
    try { return await api(path, method, body, true); } finally { CONFIRM = ""; }
  }
  if (!res.ok) throw new Error(data.error || "خطأ في الخادم");
  return data;
}

// ---- إشعارات ----
function toast(msg, kind = "good", action, ms = 2600) {
  const t = document.createElement("div");
  t.className = "toast " + kind + (action ? " has-action" : "");
  const span = document.createElement("span");
  span.textContent = msg;
  t.appendChild(span);
  if (action) {
    const b = document.createElement("button");
    b.className = "toast-btn";
    b.textContent = action.label;
    b.onclick = () => { t.remove(); action.run(); };
    t.appendChild(b);
  }
  $("toasts").appendChild(t);
  setTimeout(() => t.remove(), ms);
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
    // فتحته من الإعدادات: عنوان «المفتاح العام» وزر رجوع
    $("pubkey-title").textContent = "المفتاح العام";
    $("pubkey-btn").textContent = "رجوع للوحة";
    show("pubkey-screen");
  } catch { toast("تعذّر جلب المفتاح", "bad"); }
}
function logout() {
  TOKEN = ""; localStorage.removeItem("abofahad_token");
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
    TOKEN = login.token; localStorage.setItem("abofahad_token", TOKEN);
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
        $("otp").classList.remove("hidden");
        if (code) { window.otpError && window.otpError(); $("login-err").textContent = data.error || "رمز التحقق غير صحيح"; }
        else $("login-2fa").focus();
        return;
      }
      $("login-err").textContent = data.error || "خطأ في الدخول";
      return;
    }
    TOKEN = data.token; localStorage.setItem("abofahad_token", TOKEN);
    $("login-pw").value = ""; $("login-2fa").value = ""; window.otpPaint && window.otpPaint();
    $("otp").classList.add("hidden");
    showApp();
  } catch (e) { $("login-err").textContent = "تعذّر الوصول للخادم"; }
}

// ---- إشعار للجميع (APNs) — العنوان ثابت AboFahad ----
async function loadPushInfo() {
  try {
    const r = await api("/push/count");
    const el = $("push-status");
    if (!r.configured) {
      el.textContent = "إعدادات APNs غير مكتملة في الخادم";
      el.classList.add("warn");
    } else {
      el.innerHTML = icon("users") + "الأجهزة المسجّلة: <b>" + Number(r.devices || 0) + "</b>";
      el.classList.remove("warn");
    }
  } catch {}
}
$("push-send").onclick = async () => {
  const body = $("push-body").value.trim();
  if (!body) return toast("اكتب نص الإشعار", "bad");
  $("push-send").disabled = true;
  try {
    const r = await api("/push/send", "POST", { body });
    toast(`أُرسل ✓ · ${r.sent} جهاز` + (r.failed ? ` · فشل ${r.failed}` : ""));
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
    toast(r.devices ? `أُرسل التذكير ✓ · ${r.sent} جهاز` : "لا توجد أجهزة مسجّلة لهذا الصديق", r.devices ? "good" : "bad");
  } catch (e) { toast(e.message, "bad"); }
}

// ---- تحميل القائمة ----
let LATEST_VERSION = "";
let NOTIFY_ID = "";
async function load() {
  try {
    const { licenses, stats, notifyLicense, log } = await api("/licenses");
    LICENSES = licenses;
    NOTIFY_ID = notifyLicense || "";
    LATEST_VERSION = latestVersion(licenses);
    $("st-total").textContent = stats.total;
    $("st-active").textContent = stats.active;
    $("st-revoked").textContent = stats.revoked;
    $("st-pending").textContent = stats.pending || 0;
    drawRing(stats);
    renderRequests();
    render();
    renderLog(log || []);
    if (window.loadExtras) window.loadExtras();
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
  return `<div class="req">
    <div class="lic-head">
      <div class="avatar gold">${esc(initial(l.name))}</div>
      <div class="lic-id">
        <div class="lic-name">${esc(l.name) || "بدون اسم"}</div>
        <div class="lic-meta">
          <span class="dev" onclick="copyText('${l.device}','نُسخ رقم الجهاز')" title="نسخ">${l.device}</span>
          ${l.version ? `<span class="badge ver">v${esc(l.version)}</span>` : ""}
          <span>طلب ${when}</span>
        </div>
      </div>
    </div>
    <div class="actions two">
      <button class="btn btn-primary" onclick="approve('${l.id}')">${icon("check")}تفعيل</button>
      <button class="btn btn-outline-red" onclick="reject('${l.id}')">رفض</button>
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
      (l.device || "").toLowerCase().includes(q) ||
      (l.code || "").toLowerCase().includes(q));
  }
  if (!items.length) {
    box.innerHTML = `<div class="empty">
      ${icon("people")}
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
    ? `<span class="full">تفعّل: ${fmtDate(l.activated_at)}</span><span>مفعّل منذ: ${duration(l.activated_at)}</span>`
    : `<span class="full pending">لم يُفعّل بعد</span>`;
  // الإصدار: عادي إن كان الأحدث، برتقالي "قديم" إن كان أقدم
  let verBadge = "";
  if (l.version) {
    const old = LATEST_VERSION && cmpVer(l.version, LATEST_VERSION) < 0;
    verBadge = old
      ? `<span class="badge old"><bdi>v${esc(l.version)}</bdi> قديم</span>`
      : `<span class="badge ver">v${esc(l.version)}</span>`;
  }
  const isNotify = NOTIFY_ID === l.id;
  return `<div class="lic ${active ? "" : "revoked"}">
    <div class="lic-head">
      <div class="avatar ${active ? "" : "red"}">${esc(initial(l.name))}</div>
      <div class="lic-id">
        <div class="lic-name">
          ${esc(l.name) || "بدون اسم"}
          <span class="badge ${active ? "active" : "revoked"}">${active ? "فعّال" : "موقوف"}</span>
          ${verBadge}
          ${window.cardBadges ? window.cardBadges(l) : ""}
          ${isNotify ? `<span class="notify-tag">${icon("bell")}جهاز الإشعارات</span>` : ""}
        </div>
        <div class="lic-meta">${l.code ? `<span class="ucode">${esc(l.code)}</span>` : ""}<span class="dev" onclick="copyText('${l.device}','نُسخ رقم الجهاز')" title="نسخ">${l.device}</span></div>
      </div>
    </div>
    ${window.cardExtrasTop ? window.cardExtrasTop(l) : ""}
    <div class="info-box">
      ${activated}
      <span>آخر ظهور: ${seen}</span>
      ${window.cardExtrasInfo ? window.cardExtrasInfo(l) : ""}
    </div>
    ${window.cardIssues ? window.cardIssues(l) : ""}
    <div class="actions three">
      <button class="btn btn-soft" onclick="openMessage('${l.id}')">${icon("send")}رسالة</button>
      ${active
        ? `<button class="btn btn-danger-soft" onclick="setStatus('${l.id}','revoke')">إيقاف</button>`
        : `<button class="btn btn-mint-soft" onclick="setStatus('${l.id}','enable')">تفعيل</button>`}
      <button class="btn btn-soft" onclick="openMore('${l.id}')">المزيد</button>
    </div>
  </div>`;
}

// ---- موافقة / رفض طلب ----
async function approve(id, opts) {
  if (!opts && window.openApprove) return window.openApprove(id);
  try {
    const r = await api("/approve", "POST", { id, ...(opts || {}) });
    toast(r.pushed ? "تم التفعيل وأُرسل الإشعار ✓" : "تم التفعيل ✓ (إشعار الترحيب يوصله أول ما يسجّل جهازه)");
    load();
  } catch (e) { toast(e.message, "bad"); }
}
function reject(id) {
  const l = LICENSES.find((x) => x.id === id);
  confirmModal(`رفض طلب "${esc(l && l.name) || (l && l.device)}"؟`,
    "يُحذف الطلب، ويقدر الصديق يرسل طلبًا جديدًا من نفس الجهاز.", "x",
    async () => { try { await api("/reject", "POST", { id }); undoToast(id, "رُفض الطلب"); load(); } catch (e) { toast(e.message, "bad"); } });
}

// ---- إجراءات ----
async function setStatus(id, action, quiet) {
  try {
    await api("/" + action, "POST", { id });
    if (quiet) toast("تم التراجع ✓");
    else if (action === "revoke") toast("أُوقف الوصول", "good", { label: "تراجع", run: () => setStatus(id, "enable", true) }, 10000);
    else toast("أُعيد التفعيل");
    load();
  } catch (e) { toast(e.message, "bad"); }
}
// تراجع خلال ١٠ ثواني بعد الحذف/الرفض
function undoToast(id, msg) {
  toast(msg, "good", { label: "تراجع", run: async () => {
    try { await api("/undo-delete", "POST", { id }); toast("تم التراجع ✓"); load(); }
    catch (e) { toast(e.message, "bad"); }
  } }, 10000);
}
function del(id) {
  const l = LICENSES.find((x) => x.id === id);
  confirmModal(`حذف "${esc(l && l.name) || l.device}"؟`, "", "trash",
    async () => { try { await api("/license", "DELETE", { id }); undoToast(id, "حُذف الحساب"); load(); } catch (e) { toast(e.message, "bad"); } });
}
function editLic(id) {
  const l = LICENSES.find((x) => x.id === id);
  modal(`<h3>تعديل الاسم</h3>
    <div class="field center"><label for="m-name">الاسم</label><input id="m-name" class="input center" value="${esc(l.name) || ""}"></div>
    <div class="modal-actions">
      <button class="btn btn-primary" id="m-save">حفظ</button>
      <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
    </div>`, "تعديل الاسم");
  $("m-save").onclick = async () => {
    try { await api("/rename", "POST", { id, name: $("m-name").value }); toast("حُفظ"); closeModal(); load(); }
    catch (e) { toast(e.message, "bad"); }
  };
}

// ---- نافذة منبثقة ----
// في صفحة الإعدادات وصفحة المستخدم: النوافذ تنعرض داخل الصفحة نفسها بدل ما تنبثق
function pageHost() { const id = window.__pageHost; return id ? $(id) : null; }
function modal(html, label = "") {
  const host = pageHost();
  if (host) {
    host.innerHTML = `<div class="pane" aria-label="${esc(label)}">${html}</div>`;
    host.classList.add("on");
    if (window.__pageOpened) window.__pageOpened(host);
    const first = host.querySelector("input:not([type=checkbox]):not([type=file])");
    if (first && matchMedia("(min-width: 901px)").matches) setTimeout(() => first.focus({ preventScroll: true }), 50);
    return;
  }
  $("modal-root").innerHTML = `<div class="modal-bg" onclick="if(event.target===this)closeModal()"><div class="modal" role="dialog" aria-modal="true" aria-label="${esc(label)}">${html}</div></div>`;
  const first = $("modal-root").querySelector("input");
  if (first) setTimeout(() => first.focus(), 50);
}
function closeModal() {
  $("modal-root").innerHTML = "";
  const host = pageHost();
  if (host && window.__pageClose) window.__pageClose(host);
}
function confirmModal(title, body, iconName, onYes) {
  modal(`<div class="modal-head">${tile(iconName, "red", "sm")}<h3>${title}</h3>${body ? `<p>${body}</p>` : ""}</div>
    <div class="modal-actions">
      <button class="btn btn-danger" id="m-yes">تأكيد</button>
      <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
    </div>`, title);
  $("m-yes").onclick = () => { closeModal(); onYes(); };
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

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
// ---- قائمة الأمان: التحقق بخطوتين + تغيير كلمة المرور ----
async function openSecurity() {
  let st;
  try { st = await api("/2fa/status"); } catch (e) { return toast(e.message, "bad"); }
  TWOFA_ON = !!st.enabled;
  const opt = (id, name, title, sub) => `<button class="sec-opt" id="${id}">
      <div class="tile xs">${icon(name)}</div>
      <div class="sec-opt-text"><div class="sec-opt-title">${title}</div><div class="sec-opt-sub">${sub}</div></div>
      ${icon("chev", "chev")}</button>`;
  modal(`<div class="modal-head">${tile("shield", "", "sm")}<h3>الأمان</h3></div>
    <div class="sec-opts">
      ${opt("so-2fa", "shield", "التحقق بخطوتين", st.enabled ? "مُفعّل ✓" : "غير مُفعّل")}
      ${opt("so-pw", "lock", "تغيير كلمة المرور", "يسجّل خروج كل الأجهزة")}
      ${opt("so-out", "x", "خروج من كل الأجهزة", "يبقى هذا الجهاز فقط")}
    </div>
    <div class="modal-actions one"><button class="btn btn-soft" onclick="closeModal()">إغلاق</button></div>`, "الأمان");
  $("so-2fa").onclick = open2FA;
  $("so-pw").onclick = openPassword;
  $("so-out").onclick = () => confirmModal("خروج من كل الأجهزة؟", "يطلع أي جهاز داخل اللوحة الآن ويبقى هذا الجهاز", "x", async () => {
    try { const r = await api("/logout-all", "POST", {}); TOKEN = r.token; localStorage.setItem("abofahad_token", TOKEN); toast("سُجّل خروج كل الأجهزة الأخرى ✓"); }
    catch (e) { toast(e.message, "bad"); }
  });
}
let TWOFA_ON = false;

function openPassword() {
  modal(`<div class="modal-head">${tile("lock", "", "sm")}<h3>تغيير كلمة المرور</h3></div>
    <div class="field center"><label for="pw-cur">كلمة المرور الحالية</label><input id="pw-cur" class="input center" type="password" autocomplete="current-password"></div>
    <div class="field center"><label for="pw-new">كلمة المرور الجديدة</label><input id="pw-new" class="input center" type="password" autocomplete="new-password"></div>
    <div class="field center"><label for="pw-new2">تأكيد كلمة المرور</label><input id="pw-new2" class="input center" type="password" autocomplete="new-password"></div>
    ${TWOFA_ON ? `<div class="field center"><label for="pw-code">رمز التحقق</label><input id="pw-code" class="input center mono" inputmode="numeric" maxlength="6" placeholder="٦ أرقام"></div>` : ""}
    <div class="modal-actions">
      <button class="btn btn-primary" id="pw-save">حفظ</button>
      <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
    </div>
    <div id="pw-err" class="error"></div>`, "تغيير كلمة المرور");
  $("pw-save").onclick = async () => {
    $("pw-err").textContent = "";
    const next = $("pw-new").value;
    if (next.length < 8) return ($("pw-err").textContent = "كلمة المرور قصيرة (8 أحرف على الأقل)");
    if (next !== $("pw-new2").value) return ($("pw-err").textContent = "كلمتا المرور غير متطابقتين");
    try {
      const r = await api("/password", "POST", {
        current: $("pw-cur").value, next, code: TWOFA_ON ? $("pw-code").value.trim() : "",
      });
      TOKEN = r.token; localStorage.setItem("abofahad_token", TOKEN);
      closeModal(); toast("تم تغيير كلمة المرور، وخرجت كل الأجهزة الثانية");
      load();
    } catch (e) { $("pw-err").textContent = e.message; }
  };
}

// ---- سجل العمليات ----
const LOG_KIND = {
  approve: ["check", "", (n) => "فعّلت " + n],
  enable: ["play", "", (n) => "أعدت تفعيل " + n],
  revoke: ["pause", "gold", (n) => "أوقفت " + n],
  reject: ["x", "red", (n) => "رفضت طلب " + n],
  delete: ["trash", "red", (n) => "حذفت " + n],
  password: ["lock", "", () => "غيّرت كلمة المرور"],
  "2fa_on": ["shield", "", () => "فعّلت التحقق بخطوتين"],
  "2fa_off": ["shield", "gold", () => "عطّلت التحقق بخطوتين"],
  update: ["bell", "", (v) => "أُرسل تنبيه التحديث v" + v],
  expired: ["pause", "gold", (n) => "انتهت مدة " + n],
  rule_suspend: ["pause", "gold", (n) => "قاعدة: أوقفت " + n],
  rule_remind: ["bell", "", (n) => "قاعدة: ذكّرت " + n],
  undo: ["check", "", (n) => "تراجعت عن حذف " + n],
  settings: ["gear", "", () => "عدّلت الإعدادات"],
  backup: ["copy", "", () => "صدّرت نسخة احتياطية"],
  restore: ["copy", "gold", () => "استوردت نسخة احتياطية"],
  transfer: ["users", "", (n) => "نقلت حساب " + n + " لجوال جديد"],
  support_resync: ["gear", "", (n) => "أعدت مزامنة ساعة " + n],
  support_clear_cache: ["gear", "", (n) => "مسحت ذاكرة " + n],
  support_logout_chatgpt: ["lock", "gold", (n) => "طلّعت " + n + " من ChatGPT"],
  tf_invite: ["users", "", (n) => "دعوت " + n + " لـ TestFlight"],
  build: ["play", "", () => "بدأت بناء نسخة جديدة"],
  passkey_add: ["shield", "", () => "سجّلت Face ID"],
  passkey_del: ["shield", "gold", () => "حذفت Face ID"],
  auto_activate: ["check", "", (n) => "تفعّل " + n + " تلقائياً"],
  invite_ok: ["send", "", (n) => "وافقت على دعوة " + n],
  invite_no: ["x", "red", (n) => "رفضت طلب دعوة " + n],
  tf_remove: ["trash", "red", (n) => "شلت " + n + " من TestFlight"],
  tf_remove_fail: ["alert", "red", (n) => "تعذّر حذف " + n + " من Apple"],
  link_invite: ["link", "", (n) => "ربطت " + n + " بدعوته"],
  unlink_invite: ["x", "gold", (n) => "فكّيت ربط " + n],
  tf_resend: ["send", "", (n) => "أعدت إرسال دعوة " + n],
  tf_pause: ["pause", "gold", (n) => "أوقفت " + n + " في TestFlight"],
  tf_resume: ["play", "", (n) => "رجّعت " + n + " في TestFlight"],
  push_all: ["bell", "", (n) => "أرسلت إشعاراً للجميع" + (+n ? " · " + n + " جهاز" : "")],
  push_one: ["bell", "", (n) => "أرسلت إشعاراً إلى " + n],
  logout_all: ["x", "gold", () => "سجّلت خروج كل الأجهزة"],
  log_clear: ["trash", "red", (n) => "مسحت السجل" + (+n ? " · " + n + " عملية" : "")],
};
function logWhen(ms) {
  const d = new Date(ms), now = new Date();
  const time = d.toLocaleTimeString("ar-SA-u-nu-latn", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "أمس";
  return d.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long" });
}
function logRows(list) {
  if (!list.length) return `<div class="log-empty">ما فيه عمليات للحين</div>`;
  return list.map((e) => {
    const k = LOG_KIND[e.action] || ["check", "", () => e.action];
    const name = (e.name || "").trim() || "بدون اسم";
    return `<div class="log-row"><div class="log-ico ${k[1]}">${icon(k[0])}</div>
      <div class="log-text">${esc(k[2](name))}</div><div class="log-when">${logWhen(e.ts)}</div></div>`;
  }).join("");
}
function renderLog(list) {
  $("log-card").classList.remove("hidden");
  $("log-list").innerHTML = logRows(list);
}
async function openLog() {
  let r;
  try { r = await api("/log"); } catch (e) { return toast(e.message, "bad"); }
  modal(`<div class="modal-head"><h3>سجل العمليات</h3></div>
    <div class="log-list">${logRows(r.log || [])}</div>
    <div class="modal-actions one"><button class="btn btn-soft" onclick="closeModal()">إغلاق</button></div>`, "سجل العمليات");
}

async function open2FA() {
  let st;
  try { st = await api("/2fa/status"); } catch (e) { return toast(e.message, "bad"); }
  if (st.enabled) {
    modal(`<div class="modal-head">${tile("shield", "", "sm")}<h3>التحقق بخطوتين</h3>
        <div class="state">الحالة: <b>مُفعّل ✓</b></div>
        <p>لتعطيله أدخل الرمز الحالي من تطبيق المصادقة.</p></div>
      <input id="tf-code" class="input center mono" inputmode="numeric" maxlength="6" placeholder="٦ أرقام" aria-label="الرمز">
      <div class="modal-actions">
        <button class="btn btn-danger-soft" id="tf-disable">تعطيل</button>
        <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
      </div>
      <div id="tf-err" class="error"></div>`, "التحقق بخطوتين");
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
  modal(`<div class="modal-head">${tile("shield", "", "sm")}<h3>تفعيل التحقق بخطوتين</h3>
      <p>افتح تطبيق مصادقة مثل Google Authenticator وامسح الرمز ثم أدخل الرقم الظاهر</p></div>
    ${img ? `<img class="qr" src="${img}" alt="رمز QR">` : ""}
    <div class="keybox">
      <div class="keybox-head"><span class="keybox-label">أو أدخل المفتاح يدوياً</span>
        <button class="btn-copy" onclick="copyText('${setup.secret}','نُسخ المفتاح')">${icon("copy")}نسخ</button></div>
      <code class="key-val">${setup.secret}</code>
    </div>
    <div class="field center"><label for="tf-code">الرمز من التطبيق</label>
      <input id="tf-code" class="input center mono" inputmode="numeric" maxlength="6" placeholder="٦ أرقام"></div>
    <div class="modal-actions">
      <button class="btn btn-primary" id="tf-enable">تأكيد التفعيل</button>
      <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
    </div>
    <div id="tf-err" class="error"></div>`, "تفعيل التحقق بخطوتين");
  $("tf-enable").onclick = async () => {
    $("tf-err").textContent = "";
    try { await api("/2fa/enable", "POST", { code: $("tf-code").value.trim() }); closeModal(); toast("تم تفعيل التحقق بخطوتين ✓"); }
    catch (e) { $("tf-err").textContent = e.message; }
  };
}

window.copyText = copyText; window.api = api; window.toast = toast; window.load = load; window.modal = modal; window.confirmModal = confirmModal;
window.esc = esc; window.icon = icon; window.tile = tile; window.relTime = relTime; window.fmtDate = fmtDate; window.approve = approve; window.reject = reject;
window.getLicenses = () => LICENSES; window.getNotifyId = () => NOTIFY_ID; window.isActive2fa = () => TWOFA_ON; window.setToken = (t) => { TOKEN = t; localStorage.setItem("abofahad_token", t); };
 window.showApp = showApp; window.showPubkey = showPubkey;
window.logout = logout; window.setStatus = setStatus;
window.del = del; window.editLic = editLic; window.closeModal = closeModal;
window.openSecurity = openSecurity; window.openLog = openLog;
