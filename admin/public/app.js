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
  if (!res.ok) throw new Error([data.error, data.detail].filter(Boolean).join(" — ") || "خطأ في الخادم");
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
  catch { toast("تعذّر النسخ — انسخه يدويًا", "bad"); }
}

// ---- التنقل بين الشاشات ----
function show(which) {
  ["setup", "pubkey-screen", "login", "app"].forEach((s) => $(s).classList.add("hidden"));
  $(which).classList.remove("hidden");
}
function showApp() { show("app"); load(); }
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
async function doLogin() {
  $("login-err").textContent = "";
  try {
    const r = await api("/login", "POST", { password: $("login-pw").value });
    TOKEN = r.token; localStorage.setItem("aecgpt_token", TOKEN);
    $("login-pw").value = "";
    showApp();
  } catch (e) { $("login-err").textContent = e.message; }
}

// ---- إصدار ترخيص ----
$("iss-btn").onclick = async () => {
  const name = $("iss-name").value.trim();
  const device = $("iss-device").value.trim().toUpperCase();
  const note = $("iss-note").value.trim();
  if (!device) return toast("أدخل رقم الجهاز", "bad");
  $("iss-btn").disabled = true;
  try {
    const r = await api("/issue", "POST", { name, device, note });
    $("iss-code").textContent = r.code;
    $("iss-result").classList.remove("hidden");
    $("iss-copy").onclick = () => copyText(r.code, "نُسخ الكود");
    $("iss-wa").onclick = () => copyText(waMessage(name, r.code), "نُسخت رسالة واتساب");
    $("iss-name").value = ""; $("iss-device").value = ""; $("iss-note").value = "";
    toast("تم إصدار الترخيص ✓");
    load();
  } catch (e) {
    toast(e.message, "bad");
    if (e.message.includes("بالفعل")) $("iss-result").classList.add("hidden");
  } finally { $("iss-btn").disabled = false; }
};
function waMessage(name, code) {
  return `مرحبا ${name || ""}👋\nهذا كود تفعيل تطبيق AECGPT الخاص بك:\n\n${code}\n\nافتح التطبيق، الصق الكود في شاشة التفعيل، واضغط تفعيل. مرة واحدة فقط.`;
}

// ---- تحميل القائمة ----
async function load() {
  try {
    const { licenses, stats } = await api("/licenses");
    LICENSES = licenses;
    $("st-total").textContent = stats.total;
    $("st-active").textContent = stats.active;
    $("st-revoked").textContent = stats.revoked;
    render();
    loadDevices();
  } catch (e) { toast(e.message, "bad"); }
}

// ---- أجهزة UDID ----
async function loadDevices() {
  try {
    const { devices } = await api("/devices");
    const box = $("devices");
    if (!devices.length) {
      box.innerHTML = `<div class="empty" style="padding:28px">لا أجهزة بعد — أرسل رابط الجمع لأصحابك</div>`;
      return;
    }
    box.innerHTML = devices.map((d) => `<div class="lic ${d.used ? "revoked" : ""}">
      <div class="lic-main">
        <div class="lic-name">${esc(d.name) || "بدون اسم"}
          ${d.used ? '<span class="badge revoked">تم</span>' : '<span class="badge active">جديد</span>'}</div>
        <div class="lic-meta">
          <span class="dev" onclick="copyText('${d.udid}','نُسخ UDID')" title="نسخ">${d.udid}</span>
          <span>${esc(d.product) || ""}${d.version ? " · iOS " + esc(d.version) : ""}</span>
        </div>
      </div>
      <div class="lic-actions">
        <button class="btn btn-sm" onclick="copyText('${d.udid}','نُسخ UDID')">نسخ الرقم</button>
        <button class="btn btn-sm btn-ghost" onclick="markDevice('${d.udid}',${d.used ? 0 : 1})">${d.used ? "تراجع" : "علّم تم"}</button>
        <button class="btn btn-sm btn-ghost btn-danger" onclick="delDevice('${d.udid}')">حذف</button>
      </div>
    </div>`).join("");
  } catch (e) { /* القائمة اختيارية */ }
}
async function markDevice(udid, used) {
  try { await api("/device-used", "POST", { udid, used }); loadDevices(); } catch (e) { toast(e.message, "bad"); }
}
async function delDevice(udid) {
  try { await api("/device", "DELETE", { udid }); toast("حُذف"); loadDevices(); } catch (e) { toast(e.message, "bad"); }
}
window.markDevice = markDevice; window.delDevice = delDevice;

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

function render() {
  const box = $("licenses");
  let items = LICENSES.filter((l) => FILTER === "all" || l.status === (FILTER === "active" ? "active" : "revoked"));
  if (QUERY) {
    const q = QUERY.toLowerCase();
    items = items.filter((l) =>
      (l.name || "").toLowerCase().includes(q) ||
      (l.device || "").toLowerCase().includes(q) ||
      (l.note || "").toLowerCase().includes(q));
  }
  if (!items.length) {
    box.innerHTML = `<div class="empty">
      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M8 4v5"/></svg>
      <div>${LICENSES.length ? "لا نتائج مطابقة" : "لا توجد تراخيص بعد — أصدر أول ترخيص من الأعلى"}</div>
    </div>`;
    return;
  }
  box.innerHTML = items.map(licCard).join("");
}

function licCard(l) {
  const active = l.status === "active";
  const seen = l.last_seen ? relTime(l.last_seen) : "لم يُفعّل بعد";
  return `<div class="lic ${active ? "" : "revoked"}">
    <div class="lic-main">
      <div class="lic-name">
        ${esc(l.name) || "بدون اسم"}
        <span class="badge ${active ? "active" : "revoked"}">${active ? "فعّال" : "موقوف"}</span>
        <span class="badge wm">#${l.watermark}</span>
      </div>
      <div class="lic-meta">
        <span class="dev" onclick="copyText('${l.device}','نُسخ رقم الجهاز')" title="نسخ">${l.device}</span>
        <span>آخر ظهور: ${seen}</span>
        <span>فحوصات: ${l.checks || 0}</span>
        ${l.note ? `<span>${esc(l.note)}</span>` : ""}
      </div>
    </div>
    <div class="lic-actions">
      <button class="btn btn-sm" onclick="resend('${l.id}')">إرسال الكود</button>
      ${active
        ? `<button class="btn btn-sm btn-danger" onclick="setStatus('${l.id}','revoke')">إيقاف</button>`
        : `<button class="btn btn-sm" onclick="setStatus('${l.id}','enable')">تفعيل</button>`}
      <button class="btn btn-sm btn-ghost" onclick="editLic('${l.id}')">تعديل</button>
      <button class="btn btn-sm btn-ghost btn-danger" onclick="del('${l.id}')">حذف</button>
    </div>
  </div>`;
}

// ---- إجراءات ----
async function setStatus(id, action) {
  try { await api("/" + action, "POST", { id }); toast(action === "revoke" ? "أُوقف الوصول" : "أُعيد التفعيل"); load(); }
  catch (e) { toast(e.message, "bad"); }
}
async function resend(id) {
  try {
    const { code } = await api("/recode", "POST", { id });
    const l = LICENSES.find((x) => x.id === id);
    copyText(waMessage(l && l.name, code), "نُسخت رسالة واتساب جاهزة");
  } catch (e) { toast(e.message, "bad"); }
}
function del(id) {
  const l = LICENSES.find((x) => x.id === id);
  confirmModal(`حذف ترخيص "${esc(l && l.name) || l.device}"؟`,
    "الصديق لن يقدر يفعّل من جديد على نفس الجهاز إلا بإصدار ترخيص جديد.",
    async () => { try { await api("/license", "DELETE", { id }); toast("حُذف الترخيص"); load(); } catch (e) { toast(e.message, "bad"); } });
}
function editLic(id) {
  const l = LICENSES.find((x) => x.id === id);
  modal(`<h3>تعديل الترخيص</h3>
    <div class="field"><label>الاسم</label><input id="m-name" class="input" value="${esc(l.name) || ""}"></div>
    <div class="field"><label>ملاحظة</label><input id="m-note" class="input" value="${esc(l.note) || ""}"></div>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
      <button class="btn btn-primary" id="m-save">حفظ</button>
    </div>`);
  $("m-save").onclick = async () => {
    try { await api("/rename", "POST", { id, name: $("m-name").value, note: $("m-note").value }); toast("حُفظ"); closeModal(); load(); }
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
window.copyText = copyText; window.showApp = showApp; window.showPubkey = showPubkey;
window.logout = logout; window.setStatus = setStatus; window.resend = resend;
window.del = del; window.editLic = editLic; window.closeModal = closeModal;
