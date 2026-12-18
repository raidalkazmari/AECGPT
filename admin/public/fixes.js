// تحسينات اللوحة: خانات رمز التحقق، زر الإعدادات، مسح السجل، تصدير المستخدمين، التحديث التلقائي، الخروج التلقائي
(() => {
  const $ = (id) => document.getElementById(id);
  const IDLE = 30 * 60 * 1000;
  if ($("bio-lbl")) $("bio-lbl").textContent = "الدخول بـ " + window.BIO;

  // ---------------------------------------------------------------- خانات رمز التحقق
  const otpIn = $("login-2fa"), otpRow = $("otp-row");
  const otpPaint = () => {
    if (!otpRow) return;
    const v = otpIn.value, focused = document.activeElement === otpIn;
    [...otpRow.querySelectorAll("i")].forEach((b, i) => {
      b.textContent = v[i] || "";
      b.classList.toggle("full", !!v[i]);
      b.classList.toggle("cur", focused && i === Math.min(v.length, 5));
    });
  };
  window.otpPaint = otpPaint;
  window.otpError = () => {
    otpRow.classList.remove("bad"); void otpRow.offsetWidth; otpRow.classList.add("bad");
    setTimeout(() => { otpIn.value = ""; otpPaint(); otpIn.focus(); }, 450);
  };
  if (otpIn) {
    otpIn.addEventListener("input", () => {
      const d = otpIn.value.replace(/\D/g, "").slice(0, 6);
      if (d !== otpIn.value) otpIn.value = d;
      otpRow.classList.remove("bad");
      otpPaint();
      if (d.length === 6) $("login-btn").click();
    });
    ["focus", "blur", "keyup", "click"].forEach((e) => otpIn.addEventListener(e, () => {
      otpIn.setSelectionRange(otpIn.value.length, otpIn.value.length); otpPaint();
    }));
    otpPaint();
  }

  // ---------------------------------------------------------------- زر الإعدادات يفتح ويقفل
  let lastHash = "#home";
  const isSet = () => (location.hash || "").startsWith("#settings");
  const paintGear = () => { const m = $("m-set"); if (m) m.classList.toggle("on", isSet()); };
  window.addEventListener("hashchange", () => { if (!isSet()) lastHash = location.hash || "#home"; paintGear(); });
  if (!isSet() && location.hash) lastHash = location.hash;
  paintGear();
  window.toggleSettings = () => {
    if (isSet()) location.hash = lastHash.slice(1) || "home";
    else window.openSettings();
  };

  // ---------------------------------------------------------------- مسح السجل
  window.clearLog = () => {
    const n = $("log-count") ? $("log-count").textContent : "";
    window.confirmModal("مسح السجل؟", `تنمسح كل العمليات${n ? " · " + n : ""} ولا يمكن استرجاعها`, "trash", async () => {
      try { await api("/log", "DELETE"); toast("انمسح السجل ✓"); window.loadFullLog && window.loadFullLog(); window.load && window.load(); }
      catch (e) { toast(e.message, "bad"); }
    });
  };

  // ---------------------------------------------------------------- تصدير المستخدمين
  const fmt = (ms) => {
    if (!ms) return "";
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(ms));
    const g = (t) => (p.find((x) => x.type === t) || {}).value || "";
    return `${g("year")}-${g("month")}-${g("day")} ${g("hour")}:${g("minute")}`;
  };
  const ST = { active: "فعّال", pending: "بانتظار التفعيل", revoked: "موقوف" };
  window.exportUsers = () => {
    const list = (window.getLicenses && window.getLicenses()) || [];
    if (!list.length) return toast("ما فيه مستخدمين", "bad");
    const groups = ((window.getExtras && window.getExtras()) || {}).groups || [];
    const head = ["الاسم", "الرمز", "الحالة", "المجموعة", "الجوال", "iOS", "الإصدار", "آخر ظهور", "تاريخ التفعيل", "الإيميل"];
    const rows = list.map((l) => {
      const i = l.info || {}, g = groups.find((x) => x.id === l.group_id);
      return [l.name || "", l.code || "", ST[l.status] || l.status || "", g ? g.name : "", i.model || "", i.ios || "",
        l.version || "", fmt(l.last_seen), fmt(l.activated_at), l.email || ""];
    });
    const cell = (v) => { v = String(v ?? ""); return /[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    const csv = "\uFEFF" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `AboFahad-users-${fmt(Date.now()).slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`تم تصدير ${list.length} مستخدم ✓`);
  };

  // ---------------------------------------------------------------- التحديث التلقائي وتنبيه الطلبات الجديدة
  const appOn = () => $("app") && !$("app").classList.contains("hidden");
  const BASE_TITLE = document.title;
  let known = null;
  async function pendingNow() {
    const lic = ((window.getLicenses && window.getLicenses()) || []).filter((l) => l.status === "pending").length;
    let inv = 0;
    try { inv = ((await api("/invites")).invites || []).filter((x) => x.status === "pending").length; } catch {}
    return lic + inv;
  }
  async function checkNew() {
    const n = await pendingNow();
    document.title = n ? `(${n}) ${BASE_TITLE}` : BASE_TITLE;
    if (known !== null && n > known)
      toast(n - known === 1 ? "وصل طلب جديد" : `وصلت ${n - known} طلبات جديدة`, "good", { label: "عرض", run: () => window.alertClick("pending") }, 8000);
    known = n;
  }
  const busy = () => document.querySelector("#modal-root .modal, #modal-root .backdrop") ||
    ["INPUT", "TEXTAREA", "SELECT"].includes((document.activeElement || {}).tagName);
  async function refresh() {
    if (!appOn() || document.hidden || busy()) return;
    try { await window.load(); } catch {}
    if ((location.hash || "#home").startsWith("#log")) window.loadFullLog && window.loadFullLog();
    checkNew();
  }
  setInterval(refresh, 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { touch(); refresh(); } });
  // أول قراءة بعد ما تفتح اللوحة
  const firstCheck = setInterval(() => { if (appOn() && window.getLicenses && (window.getLicenses() || []).length) { clearInterval(firstCheck); checkNew(); } }, 1500);

  // ---------------------------------------------------------------- الخروج التلقائي بعد ٣٠ دقيقة بدون استخدام
  let lastWrite = 0;
  function touch() {
    const now = Date.now();
    if (now - lastWrite < 15000) return;
    lastWrite = now;
    try { localStorage.setItem("abofahad_last", String(now)); } catch {}
  }
  ["pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach((e) => window.addEventListener(e, touch, { passive: true }));
  touch();
  setInterval(() => {
    if (!appOn()) return;
    let last = 0;
    try { last = +localStorage.getItem("abofahad_last") || 0; } catch {}
    if (last && Date.now() - last > IDLE) {
      window.logout ? window.logout() : location.reload();
      known = null; document.title = BASE_TITLE;
      toast("سُجّل خروجك تلقائياً بعد ٣٠ دقيقة بدون استخدام", "good", null, 6000);
    }
  }, 30 * 1000);
})();
