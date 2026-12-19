// لوحة AboFahad — الميزات الإضافية
// المدة، المجموعات، رسالة لشخص، التنبيهات الذكية، القواعد، أوقات الهدوء، النسخ الاحتياطي،
// الوضع الفاتح، إجبار التحديث و«ما الجديد»، معلومات الجهاز والأعطال، الدعم عن بعد، نقل الحساب،
// TestFlight، Codemagic، المساعد، و Face ID.
(function () {
  const $ = (id) => document.getElementById(id);
  const DAY = 86400000;
  let X = { groups: [], settings: {}, integrations: {}, passkeys: 0, alerts: [] };

  // ---------------------------------------------------------------- المظهر (فاتح / داكن)
  const THEME_KEY = "abofahad_theme";
  function applyTheme(t) {
    document.documentElement.dataset.theme = t === "light" ? "light" : "dark";
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = t === "light" ? "#F3F8F6" : "#07100F";
    const b = $("theme-btn");
    if (b) { b.innerHTML = icon(t === "light" ? "moon" : "sun"); b.title = t === "light" ? "الوضع الداكن" : "الوضع الفاتح"; }
  }
  function currentTheme() { try { return localStorage.getItem(THEME_KEY) || "dark"; } catch { return "dark"; } }
  window.toggleTheme = () => {
    const t = currentTheme() === "light" ? "dark" : "light";
    try { localStorage.setItem(THEME_KEY, t); } catch {}
    applyTheme(t);
  };
  // أيقونات إضافية
  const EXTRA_ICONS = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    send: '<path d="M21 3 10.5 13.5"/><path d="M21 3 14.5 21l-4-7.5L3 9.5z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    tool: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z"/>',
    swap: '<path d="M7 4 3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8"/>',
    face: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 16a4 4 0 0 0 5 0"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    box: '<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>',
    rocket: '<path d="M12 15l-3-3c1-4.5 4-8 9.5-8.5C18 9 14.5 12 12 15z"/><path d="M9 12l-4 .5L7 9h3M12 15l-.5 4 3-2v-3"/><circle cx="15" cy="8" r="1.3"/>',
    alert: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    group: '<circle cx="8" cy="9" r="3"/><circle cx="16.5" cy="9" r="3"/><path d="M2.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M13.5 15c.9-.4 1.9-.5 3-.5 2.5 0 4.7 1.5 5.5 4.5"/>',
    rule: '<path d="M4 6h10M4 12h7M4 18h10"/><path d="M17 9l3 3-3 3"/>',
    moonq: '<path d="M18 14.5A7 7 0 0 1 9.5 6a7 7 0 1 0 8.5 8.5z"/><path d="M17 3v3M15.5 4.5h3"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l2 2"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    play: '<path d="M7 5l12 7-12 7z"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    watch: '<rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6l.6-3h4.8l.6 3M9 18l.6 3h4.8l.6-3"/>',
  };
  // نضيفها لأيقونات اللوحة الأصلية (تستخدمها tile و icon)
  try { Object.assign(ICONS, EXTRA_ICONS); } catch {}
  window.icon = ((orig) => (n, c) => EXTRA_ICONS[n] ? `<svg class="ico ${c || ""}" viewBox="0 0 24 24">${EXTRA_ICONS[n]}</svg>` : orig(n, c))(window.icon);
  const icon = (n, c) => window.icon(n, c);
  applyTheme(currentTheme());

  // ---------------------------------------------------------------- التحميل
  window.getExtras = () => X;
  window.loadExtras = async function () {
    try { X = await api("/extras"); } catch { return; }
    renderAlerts();
    renderPushTarget();
    renderIntegrations();
    rerenderCards();
    loadIssues();
  };
  function rerenderCards() {
    // نعيد رسم البطاقات بعد ما تجي المجموعات (للأسماء والألوان)
    const q = document.getElementById("q");
    if (q) q.dispatchEvent(new Event("input"));
  }

  // ---------------------------------------------------------------- التنبيهات الذكية
  function renderAlerts() {
    const box = $("alerts");
    const list = X.alerts || [];
    if (!list.length) { box.classList.add("hidden"); box.innerHTML = ""; return; }
    box.classList.remove("hidden");
    const icoFor = { inactive: "clock", old: "rocket", expiring: "clock", issues: "alert", pending: "users", queue: "moonq" };
    box.innerHTML = list.map((a) => `<button class="alert ${a.tone}" onclick="alertClick('${a.kind}')">${icon(icoFor[a.kind] || "bell")}<span>${esc(a.text)}</span></button>`).join("");
  }
  window.alertClick = (kind) => {
    const map = { inactive: "active", old: "active", expiring: "active", issues: "active" };
    if (kind === "issues") { const c = $("issues-card"); if (c) c.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (kind === "pending") { const c = $("requests-card"); if (c) c.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (kind === "queue") return openSettings("quiet");
    const chip = document.querySelector(`.chip[data-f="${map[kind] || "all"}"]`);
    if (chip) chip.click();
    $("licenses").scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // ---------------------------------------------------------------- إشعار: للجميع أو لمجموعة
  function renderPushTarget() {
    const sel = $("push-target");
    if (!sel) return;
    const cur = sel.value;
    sel.innerHTML = `<option value="">الجميع</option>` + (X.groups || []).map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join("");
    sel.value = [...sel.options].some((o) => o.value === cur) ? cur : "";
    const q = $("quiet-note");
    if (q) {
      const s = X.settings && X.settings.quiet;
      q.classList.toggle("hidden", !(s && s.on));
      if (s && s.on) q.innerHTML = icon("moonq") + (X.quietNow ? "وقت الهدوء الحين: الإشعار بيوصل الساعة " : "وقت الهدوء من ") + (X.quietNow ? s.end : `${s.start} إلى ${s.end}`);
    }
  }
  // نعيد ربط زر الإرسال: للجميع أو لمجموعة
  function hookPush() {
    const btn = $("push-send");
    if (!btn) return;
    btn.onclick = async () => {
      const body = $("push-body").value.trim();
      if (!body) return toast("اكتب نص الإشعار", "bad");
      const group = $("push-target").value;
      btn.disabled = true;
      try {
        const r = group ? await api("/push/group", "POST", { group, body }) : await api("/push/send", "POST", { body });
        if (r.queued) toast(`يوصل بعد وقت الهدوء · ${r.queued} جهاز ✓`);
        else toast(`أُرسل ✓ · ${r.sent} جهاز` + (r.failed ? ` · فشل ${r.failed}` : ""));
        $("push-body").value = "";
        loadExtras();
      } catch (e) { toast(e.message, "bad"); }
      finally { btn.disabled = false; }
    };
  }

  // ---------------------------------------------------------------- بطاقة الحساب
  const groupOf = (l) => (X.groups || []).find((g) => g.id === l.group_id);
  window.groupName = (l) => (groupOf(l) || {}).name || "";
  function expiryText(l) {
    if (!l.expires_at) return "";
    const d = l.expires_at - Date.now();
    if (d <= 0) return "انتهت المدة";
    if (d < DAY) return "ينتهي اليوم";
    const days = Math.ceil(d / DAY);
    return days === 1 ? "ينتهي بكرة" : `باقي ${days} يوم`;
  }
  window.cardBadges = (l) => {
    let out = "";
    const g = groupOf(l);
    if (g) out += `<span class="badge grp ${g.color}">${esc(g.name)}</span>`;
    if (l.expires_at && l.status !== "pending") {
      const left = l.expires_at - Date.now();
      out += `<span class="badge ${left < 3 * DAY ? "old" : "exp"}">${expiryText(l)}</span>`;
    } else if (l.expired) out += `<span class="badge old">انتهت المدة</span>`;
    return out;
  };
  window.cardExtrasInfo = (l) => {
    const i = l.info || {};
    const parts = [];
    if (i.model) parts.push(`<span class="dev-info">${icon("phone")}<bdi>${esc(i.model)}${i.ios ? " · iOS " + esc(i.ios) : ""}</bdi></span>`);
    if (i.watch) parts.push(`<span class="dev-info">${icon("watch")}<bdi>${esc(i.watch)}${i.watchOS ? " · " + esc(i.watchOS) : ""}</bdi></span>`);
    else if (l.health && l.health.watchPaired === false) parts.push(`<span class="dev-info muted">${icon("watch")}بدون ساعة</span>`);
    return parts.join("");
  };
  window.cardIssues = (l) => {
    const list = (l.issues || []).filter((x) => !x.soft || x.kind === "nowatch");
    if (!list.length) return "";
    return `<div class="issues">${list.map((x) => `<span class="issue ${x.soft ? "soft" : ""}">${icon("alert")}${esc(x.text)}</span>`).join("")}</div>`;
  };
  window.cardToolsOld = (l) => {
    if (l.status === "pending") return "";
    return `<div class="tools">
      <button class="tool" onclick="openMessage('${l.id}')">${icon("send")}رسالة</button>
      <button class="tool" onclick="openExpiry('${l.id}')">${icon("clock")}المدة</button>
      <button class="tool" onclick="openSupport('${l.id}')">${icon("tool")}الدعم</button>
      <button class="tool" onclick="openGroupPick('${l.id}')">${icon("group")}المجموعة</button>
    </div>`;
  };
  const lic = (id) => getLicenses().find((x) => x.id === id) || {};

  // ---------------------------------------------------------------- «المزيد» في بطاقة الحساب
  window.openMore = (id) => {
    const l = lic(id);
    const active = l.status === "active";
    const isNotify = getNotifyId() === id;
    const b = (ic, t, fn, cls) => `<button class="more-b ${cls || ""}" onclick="closeModal();${fn}">${icon(ic)}${t}</button>`;
    modal(`<div class="modal-head"><div class="avatar big">${esc((l.name || "؟").trim().charAt(0))}</div>
        <h3>${esc(l.name) || "بدون اسم"}</h3>${l.code ? `<span class="ucode">${esc(l.code)}</span>` : ""}</div>
      <div class="more-grid">
        ${b("clock", "المدة", `openExpiry('${id}')`)}
        ${b("group", "المجموعة", `openGroupPick('${id}')`)}
        ${b("tool", "الدعم", `openSupport('${id}')`)}
        ${b("pen", "تعديل", `editLic('${id}')`)}
        ${active ? b("rocket", "ذكّره بالتحديث", `remind('${id}')`, "gold") : ""}
        ${active && !isNotify ? b("bell", "جهاز الإشعارات", `setNotify('${id}')`) : ""}
        ${b("trash", "حذف", `del('${id}')`, "red")}
      </div>
      <div class="modal-actions one"><button class="btn btn-soft" onclick="closeModal()">إغلاق</button></div>`, "المزيد");
  };

  // ---------------------------------------------------------------- الموافقة مع المدة
  const DURATIONS = [[7, "أسبوع"], [30, "شهر"], [90, "٣ شهور"], [0, "دائم"]];
  function durationPicker(sel) {
    return `<div class="seg" id="dur">${DURATIONS.map(([d, t]) => `<button class="seg-b ${d === sel ? "on" : ""}" data-d="${d}">${t}</button>`).join("")}</div>`;
  }
  function bindSeg(id) {
    const box = $(id);
    box.querySelectorAll(".seg-b").forEach((b) => b.onclick = () => {
      box.querySelectorAll(".seg-b").forEach((x) => x.classList.remove("on")); b.classList.add("on");
    });
    return () => { const on = box.querySelector(".seg-b.on"); return on ? parseInt(on.dataset.d, 10) : 0; };
  }
  function groupSelect(cur) {
    return `<select id="m-group" class="input center">
      <option value="">بدون مجموعة</option>
      ${(X.groups || []).map((g) => `<option value="${g.id}" ${g.id === cur ? "selected" : ""}>${esc(g.name)}</option>`).join("")}
    </select>`;
  }
  window.openApprove = (id) => {
    const l = lic(id);
    modal(`<div class="modal-head">${tile("check", "", "sm")}<h3>تفعيل ${esc(l.name) || "الطلب"}</h3></div>
      <div class="field center"><label>المدة</label>${durationPicker(0)}</div>
      ${(X.groups || []).length ? `<div class="field center"><label for="m-group">المجموعة</label>${groupSelect("")}</div>` : ""}
      <div class="modal-actions">
        <button class="btn btn-primary" id="m-ok">${icon("check")}تفعيل</button>
        <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
      </div>`, "تفعيل");
    const days = bindSeg("dur");
    $("m-ok").onclick = () => {
      const g = $("m-group") ? $("m-group").value : "";
      closeModal(); approve(id, { days: days(), group_id: g || undefined });
    };
  };
  window.openExpiry = (id) => {
    const l = lic(id);
    modal(`<div class="modal-head">${tile("clock", "", "sm")}<h3>مدة ${esc(l.name) || ""}</h3>
        <p>${l.expires_at ? "الحالية: " + expiryText(l) + " · " + fmtDate(l.expires_at) : "الحالية: دائم"}</p></div>
      <div class="field center"><label>مدة جديدة تبدأ من الحين</label>${durationPicker(-1)}</div>
      <div class="modal-actions">
        <button class="btn btn-primary" id="m-ok">حفظ</button>
        <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
      </div>`, "المدة");
    const days = bindSeg("dur");
    $("m-ok").onclick = async () => {
      if (!$("dur").querySelector(".seg-b.on")) return toast("اختر المدة", "bad");
      const d = days();
      try { await api("/license/update", "POST", { id, expires_at: d ? Date.now() + d * DAY : 0 }); closeModal(); toast("حُفظت المدة ✓"); load(); }
      catch (e) { toast(e.message, "bad"); }
    };
  };
  window.openGroupPick = (id) => {
    const l = lic(id);
    if (!(X.groups || []).length) return openSettings("groups");
    modal(`<div class="modal-head">${tile("group", "", "sm")}<h3>مجموعة ${esc(l.name) || ""}</h3></div>
      <div class="field center">${groupSelect(l.group_id || "")}</div>
      <div class="modal-actions">
        <button class="btn btn-primary" id="m-ok">حفظ</button>
        <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
      </div>`, "المجموعة");
    $("m-ok").onclick = async () => {
      try { await api("/license/update", "POST", { id, group_id: $("m-group").value }); closeModal(); toast("حُفظ ✓"); load(); }
      catch (e) { toast(e.message, "bad"); }
    };
  };

  // ---------------------------------------------------------------- رسالة لشخص واحد
  window.openMessage = (id) => {
    const l = lic(id);
    modal(`<div class="modal-head">${tile("send", "", "sm")}<h3>رسالة لـ ${esc(l.name) || "صديق"}</h3></div>
      <textarea id="m-text" class="input" rows="3" placeholder="اكتب رسالتك"></textarea>
      <div class="modal-actions">
        <button class="btn btn-primary" id="m-ok">${icon("send")}إرسال</button>
        <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
      </div>`, "رسالة");
    $("m-ok").onclick = async () => {
      const body = $("m-text").value.trim();
      if (!body) return toast("اكتب الرسالة", "bad");
      try {
        const r = await api("/push/one", "POST", { id, body });
        closeModal();
        if (r.queued) toast("بتوصله بعد وقت الهدوء ✓");
        else toast(r.devices ? "وصلته ✓" : "ما عنده جهاز مسجّل للإشعارات", r.devices ? "good" : "bad");
      } catch (e) { toast(e.message, "bad"); }
    };
  };

  // ---------------------------------------------------------------- الدعم عن بعد
  const SUPPORT = [
    ["resync", "box", "إعادة مزامنة الساعة", ""],
    ["clear_cache", "trash", "مسح الذاكرة المؤقتة", ""],
    ["logout_chatgpt", "lock", "تسجيل خروج ChatGPT", ""],
  ];
  window.openSupport = async (id) => {
    const l = lic(id);
    let last = [];
    try { last = (await api("/support?id=" + encodeURIComponent(id))).cmds || []; } catch {}
    const name = Object.fromEntries(SUPPORT.map((s) => [s[0], s[2]]));
    modal(`<div class="modal-head">${tile("tool", "", "sm")}<h3>دعم ${esc(l.name) || ""}</h3></div>
      <div class="sec-opts">${SUPPORT.map(([c, ic, t, sub]) => `<button class="sec-opt" data-c="${c}">
        <div class="tile xs ${c === "logout_chatgpt" ? "red" : ""}">${icon(ic)}</div>
        <div class="sec-opt-text"><div class="sec-opt-title">${t}</div>${sub ? `<div class="sec-opt-sub">${sub}</div>` : ""}</div>${icon("chev", "chev")}</button>`).join("")}</div>
      ${last.length ? `<div class="mini-log">${last.map((c) => `<div><span>${name[c.cmd] || c.cmd}</span><b class="${c.done_at ? "mint" : "gold"}">${c.done_at ? "تم " + relTime(c.done_at) : "بانتظار التطبيق"}</b></div>`).join("")}</div>` : ""}
      <div class="modal-actions one"><button class="btn btn-soft" onclick="closeModal()">إغلاق</button></div>`, "الدعم");
    document.querySelectorAll(".sec-opt[data-c]").forEach((b) => b.onclick = async () => {
      try { await api("/support", "POST", { id, cmd: b.dataset.c }); toast("أُرسل الأمر ✓"); openSupport(id); }
      catch (e) { toast(e.message, "bad"); }
    });
  };

  // ---------------------------------------------------------------- تعديل + نقل الحساب لجوال جديد
  window.editLic = (id) => {
    const l = lic(id);
    const pending = getLicenses().filter((x) => x.status === "pending" && x.id !== id);
    modal(`<h3>تعديل ${esc(l.name) || ""}</h3>
      <div class="field center"><label for="m-name">الاسم</label><input id="m-name" class="input center" value="${esc(l.name) || ""}"></div>
      <div class="field center"><label for="m-email">إيميل TestFlight</label><input id="m-email" class="input center mono" dir="ltr" value="${esc(l.email) || ""}" placeholder="name@icloud.com"></div>
      <div class="modal-actions">
        <button class="btn btn-primary" id="m-save">حفظ</button>
        <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
      </div>
      <div class="divider"></div>
      <div class="field center"><label>${icon("swap")} نقل الحساب لجوال جديد</label>
        ${pending.length
          ? `<select id="m-to" class="input center"><option value="">اختر طلب الجوال الجديد</option>${pending.map((p) => `<option value="${p.id}">${esc(p.name) || "بدون اسم"} · ${p.device.slice(-4)}</option>`).join("")}</select>
             <button class="btn btn-mint-soft" id="m-move">${icon("swap")}نقل</button>`
          : ``}
      </div>`, "تعديل");
    $("m-save").onclick = async () => {
      try { await api("/license/update", "POST", { id, name: $("m-name").value, email: $("m-email").value }); toast("حُفظ"); closeModal(); load(); }
      catch (e) { toast(e.message, "bad"); }
    };
    if ($("m-move")) $("m-move").onclick = async () => {
      const to = $("m-to").value;
      if (!to) return toast("اختر الطلب الجديد", "bad");
      try { await api("/transfer", "POST", { from: id, to }); closeModal(); toast("انتقل الحساب للجوال الجديد ✓"); load(); }
      catch (e) { toast(e.message, "bad"); }
    };
  };

  // ---------------------------------------------------------------- مركز الأعطال
  async function loadIssues() {
    const card = $("issues-card");
    let issues = [];
    try { issues = (await api("/issues")).issues || []; } catch {}
    const fromHealth = getLicenses().flatMap((l) => (l.issues || []).filter((i) => !i.soft).map((i) => ({ name: l.name, text: i.text })));
    if (!issues.length && !fromHealth.length) { card.classList.add("hidden"); return; }
    card.classList.remove("hidden");
    const KIND = { sync: "المزامنة", watch: "الساعة", chatgpt: "ChatGPT", push: "الإشعارات", crash: "إغلاق مفاجئ", error: "خطأ" };
    $("issues-count").textContent = issues.length + fromHealth.length;
    $("issues-list").innerHTML =
      fromHealth.map((i) => `<div class="log-row"><div class="log-ico red">${icon("alert")}</div><div class="log-text">${esc(i.name || "بدون اسم")}: ${esc(i.text)}</div><div class="log-when">الحين</div></div>`).join("") +
      issues.slice(0, 8).map((i) => `<div class="log-row"><div class="log-ico gold">${icon("alert")}</div>
        <div class="log-text">${esc(i.name || "بدون اسم")} · ${KIND[i.kind] || esc(i.kind)}<div class="log-sub">${esc(i.message)}</div></div>
        <div class="log-when">${relTime(i.ts)}</div></div>`).join("");
  }

  // ---------------------------------------------------------------- TestFlight و Codemagic
  async function renderIntegrations() {
    const tf = $("tf-card"), bd = $("build-card");
    // TestFlight
    let s = { configured: false };
    try { s = await api("/tf/status"); } catch {}
    tf.classList.remove("hidden");
    if (!s.configured) {
      $("tf-body").innerHTML = `<div class="setup-note">${icon("lock")}<div>يحتاج مفتاح App Store Connect في الخادم</div></div>`;
      $("tf-list-card").classList.add("hidden");
    } else {
      TF = s;
      const pct = s.seats == null ? 0 : Math.min(100, s.seats);
      const list = (s.invites || []);
      $("tf-list-card").classList.remove("hidden");
      $("tf-body").innerHTML = `
        ${s.error ? `<div class="setup-note bad">${icon("alert")}<div>${esc(s.error)}</div></div>` : ""}
        <div class="seatbig"><b>${s.seats == null ? "—" : s.seats}</b><span>من 100</span></div>
        <div class="seatbar"><i style="width:${pct}%"></i></div>
        ${s.members != null ? `<div class="seatchips"><span class="badge active">في الفريق ${s.members}</span><span class="badge old">دعوات معلّقة ${s.pending}</span></div>` : ""}
        <button class="btn btn-primary" onclick="openInvite()">${icon("plus")}دعوة صديق</button>`;
      $("tf-list").innerHTML = list.map(tfRow).join("") || `<div class="log-empty">ما فيه مختبرين للحين</div>`;
    }
    // Codemagic
    let b = { configured: false };
    try { b = await api("/build/status"); } catch {}
    bd.classList.remove("hidden");
    if (!b.configured) {
      $("build-body").innerHTML = `<div class="setup-note">${icon("lock")}<div>يحتاج توكن Codemagic في الخادم</div></div>`;
    } else {
      const ST = { queued: "بالانتظار", preparing: "يجهّز", fetching: "يجلب الكود", building: "يبني", testing: "يختبر", publishing: "يرفع لـ TestFlight", finished: "انتهى ✓", failed: "فشل", canceled: "أُلغي", timeout: "انتهى الوقت" };
      const bl = b.build;
      const running = bl && !["finished", "failed", "canceled", "timeout", "skipped"].includes(bl.status);
      $("build-body").innerHTML = `
        ${b.error ? `<div class="setup-note bad">${icon("alert")}<div>${esc(b.error)}</div></div>` : ""}
        ${bl ? `<div class="build-st ${bl.status === "finished" ? "mint" : bl.status === "failed" ? "red" : "gold"}">
            <div class="build-n">#${bl.index || ""}</div><div><b>${ST[bl.status] || esc(bl.status)}</b><span>${bl.startedAt ? relTime(new Date(bl.startedAt).getTime()) : ""}</span></div></div>`
          : `<div class="log-empty">ما فيه بناء من اللوحة للحين</div>`}
        <button class="btn btn-primary btn-sm" id="build-go" ${running ? "disabled" : ""}>${icon("rocket")}${running ? "يبني الحين…" : "بناء نسخة جديدة"}</button>`;
      $("build-go").onclick = () => confirmModal("بناء نسخة جديدة؟", "يبني من فرع friends ويرفعها لـ TestFlight (تقريباً ١٥ دقيقة).", "rocket", async () => {
        try { await api("/build/start", "POST", {}); toast("بدأ البناء ✓"); renderIntegrations(); } catch (e) { toast(e.message, "bad"); }
      });
      if (running) setTimeout(renderIntegrations, 30000);
    }
  }
  // ---------------------------------------------------------------- إدارة مختبرين TestFlight
  let TF = { invites: [] };
  let TF_FILTER = "all", TF_Q = "";
  const TF_ST = {
    invited: ["بانتظار قبول الدعوة", "old"], accepted: ["قبل الدعوة", "active"], tester: ["مختبر", "active"],
    installed: ["ثبّت التطبيق ✓", "active"], not_invited: ["لم تُرسل دعوة TestFlight", "old"], revoked: ["أُلغي", "revoked"],
    gone: ["غير موجود في Apple", "revoked"],
  };
  const tfState = (i) => i.remove_error ? ["تعذّر الحذف من Apple", "revoked"] : i.paused ? ["موقوف مؤقتاً", "revoked"] : (TF_ST[i.state] || [i.state || "—", "old"]);
  function tfRow(i) {
    const st = tfState(i);
    const sub = [i.orphan ? "من Apple" : "", i.lic_code, i.lic_version ? "v" + i.lic_version : "", i.updated_at ? relTime(i.updated_at) : ""].filter(Boolean).join(" · ");
    return `<div class="tf-row" onclick="openTester('${esc(i.email)}')"><div><b>${esc(i.first || "")} ${esc(i.last || "")}</b>
      <span class="dev">${esc(i.email)}</span>${sub ? `<div class="tf-sub"><bdi>${esc(sub)}</bdi></div>` : ""}</div><span class="badge ${st[1]}">${st[0]}</span></div>`;
  }
  window.openTF = async () => {
    try { TF = await api("/tf/status"); } catch {}
    const F = [["all", "الكل"], ["invited", "بانتظار القبول"], ["installed", "ثبّت"], ["not", "ما ثبّت"], ["paused", "موقوف"]];
    const match = (i) => {
      const q = TF_Q.trim().toLowerCase();
      if (q && !(`${i.first} ${i.last} ${i.email} ${i.lic_code || ""}`.toLowerCase().includes(q))) return false;
      if (TF_FILTER === "invited") return !i.paused && i.state === "invited";
      if (TF_FILTER === "installed") return !i.paused && i.state === "installed";
      if (TF_FILTER === "not") return !i.paused && i.state !== "installed" && i.state !== "invited";
      if (TF_FILTER === "paused") return !!i.paused;
      return true;
    };
    const list = (TF.invites || []).filter(match);
    modal(`<div class="modal-head">${tile("send", "", "sm")}<h3>مختبرين TestFlight</h3>
        <p><bdi>${TF.seats == null ? "—" : TF.seats} / 100</bdi> مقعد${TF.members != null ? ` · في الفريق ${TF.members} · دعوات معلّقة ${TF.pending}` : ""}</p></div>
      <div class="search"><svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg><input id="tf-q" placeholder="بحث بالاسم أو الإيميل أو ABF…" value="${esc(TF_Q)}"></div>
      <div class="tf-filter">${F.map(([k, t]) => `<button class="chip ${k === TF_FILTER ? "on" : ""}" data-k="${k}">${t}</button>`).join("")}</div>
      <div class="tf-full">${list.map(tfRow).join("") || `<div class="log-empty">ما فيه أحد</div>`}</div>
      <label class="switch-row"><span>إيقاف الحساب في اللوحة يوقف TestFlight عنه</span><input type="checkbox" id="tf-follow" ${X.settings && X.settings.tfFollow ? "checked" : ""}><i></i></label>
      <div class="modal-actions"><button class="btn btn-primary" onclick="openInvite()">${icon("plus")}دعوة صديق</button><button class="btn btn-soft" onclick="closeModal()">إغلاق</button></div>`, "TestFlight");
    document.querySelectorAll(".tf-filter .chip").forEach((c) => c.onclick = () => { TF_FILTER = c.dataset.k; openTF(); });
    const q = $("tf-q");
    q.oninput = () => { TF_Q = q.value; clearTimeout(q._t); q._t = setTimeout(() => { openTF().then(() => { const n = $("tf-q"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 350); };
    $("tf-follow").onchange = async (e) => {
      try { await api("/settings", "POST", { tfFollow: e.target.checked }); X.settings.tfFollow = e.target.checked; toast("حُفظ ✓"); }
      catch (err) { toast(err.message, "bad"); }
    };
  };
  window.openTester = (email) => {
    const i = (TF.invites || []).find((x) => x.email === email);
    if (!i) return;
    const st = tfState(i);
    const opts = getLicenses().filter((l) => l.status !== "pending" || l.id === i.license_id);
    const accepted = i.state !== "invited";
    const gone = i.state === "gone";
    modal(`<div class="modal-head"><div class="avatar big">${esc((i.first || i.email).charAt(0).toUpperCase())}</div>
        <h3>${esc(i.first || "")} ${esc(i.last || "")}</h3><span class="dev">${esc(i.email)}</span><span class="badge ${st[1]}">${st[0]}</span></div>
      ${i.remove_error ? `<div class="setup-note bad">${icon("alert")}<div>${esc(i.remove_error)}</div></div>` : ""}
      ${i.orphan ? `<div class="setup-note">${icon("alert")}<div>هذه الدعوة موجودة في Apple وما لها سجل في اللوحة</div></div>` : ""}
      <div class="two-col">
        <div class="field center"><label>الاسم الأول</label><input id="t-first" class="input center" value="${esc(i.first || "")}"></div>
        <div class="field center"><label>اسم العائلة</label><input id="t-last" class="input center" value="${esc(i.last || "")}"></div>
      </div>
      <div class="field center"><label>${icon("link")} مربوط بحساب</label><select id="t-lic" class="input center"><option value="">بدون</option>
        ${opts.map((l) => `<option value="${l.id}" ${l.id === i.license_id ? "selected" : ""}>${esc(l.name) || "بدون اسم"}${l.code ? " · " + l.code : ""}</option>`).join("")}</select>
        ${i.lic_version ? `<p class="hint">نسخة التطبيق عنده: v${esc(i.lic_version)}</p>` : ""}</div>
      <button class="btn btn-primary" id="t-save">حفظ</button>
      <div class="more-grid">
        <button class="more-b" id="t-resend">${icon("refresh")}${gone ? "إرسال الدعوة من جديد" : "إعادة إرسال الدعوة"}</button>
        ${gone ? "" : accepted
          ? (i.paused ? `<button class="more-b" id="t-pause" data-p="0">${icon("play")}إرجاع</button>` : `<button class="more-b gold" id="t-pause" data-p="1">${icon("pause")}إيقاف مؤقت</button>`)
          : `<button class="more-b gold" id="t-cancel">${icon("x")}إلغاء الدعوة</button>`}
        <button class="more-b red" id="t-del">${icon("trash")}حذف نهائي</button>
        <button class="more-b" onclick="openTF()">${icon("chev")}رجوع</button>
      </div>`, "مختبر");
    const run = async (fn, ok) => { try { await fn(); toast(ok); await renderIntegrations(); openTF(); } catch (e) { toast(e.message, "bad"); } };
    $("t-save").onclick = () => run(() => api("/tf/update", "POST", { email, first: $("t-first").value, last: $("t-last").value, licenseId: $("t-lic").value }).then(load), "حُفظ ✓");
    $("t-resend").onclick = () => run(() => gone
      ? api("/tf/invite", "POST", { email, first: $("t-first").value, last: $("t-last").value, licenseId: $("t-lic").value })
      : api("/tf/resend", "POST", { email }), "أُرسلت الدعوة ✓");
    if ($("t-pause")) $("t-pause").onclick = (e) => { const p = e.currentTarget.dataset.p === "1"; run(() => api("/tf/pause", "POST", { email, pause: p }), p ? "أُوقف مؤقتاً ✓" : "رجع ✓"); };
    if ($("t-cancel")) $("t-cancel").onclick = () => confirmModal("إلغاء الدعوة؟", "تنلغى الدعوة من Apple ويرجع لك المقعد.", "x", () => run(() => api("/tf/remove", "POST", { email }), "أُلغيت الدعوة من Apple ✓"));
    $("t-del").onclick = () => confirmModal("حذف نهائي؟", "ينشال من TestFlight ومن فريقك في Apple، ويرجع لك المقعد. حسابه في اللوحة يبقى.", "trash", () => run(() => api("/tf/remove", "POST", { email }), "انحذف من Apple ✓"));
  };

  window.openInvite = () => {
    const opts = getLicenses().filter((l) => l.status === "active" || l.status === "pending");
    modal(`<div class="modal-head">${tile("send", "", "sm")}<h3>دعوة لـ TestFlight</h3></div>
      <div class="field center"><label>الاسم الأول</label><input id="i-first" class="input center"></div>
      <div class="field center"><label>اسم العائلة</label><input id="i-last" class="input center"></div>
      <div class="field center"><label>الإيميل (Apple ID)</label><input id="i-email" class="input center mono" dir="ltr" placeholder="name@icloud.com"></div>
      ${opts.length ? `<div class="field center"><label>ربطه بحساب</label><select id="i-lic" class="input center"><option value="">بدون</option>${opts.map((l) => `<option value="${l.id}">${esc(l.name) || l.device}</option>`).join("")}</select></div>` : ""}
      <div class="modal-actions">
        <button class="btn btn-primary" id="i-ok">إرسال الدعوة</button>
        <button class="btn btn-soft" onclick="closeModal()">إلغاء</button>
      </div><div id="i-err" class="error"></div>`, "دعوة");
    $("i-ok").onclick = async () => {
      try {
        await api("/tf/invite", "POST", { first: $("i-first").value, last: $("i-last").value, email: $("i-email").value, licenseId: $("i-lic") ? $("i-lic").value : "" });
        closeModal(); toast("أُرسلت الدعوة ✓"); renderIntegrations();
      } catch (e) { $("i-err").textContent = e.message; }
    };
  };

  // ---------------------------------------------------------------- الإعدادات
  // الإعدادات صفحة: القائمة يمين، والقسم المفتوح جنبها (في الجوال يفتح مكان القائمة)
  window.openSettings = (focus) => {
    const h = "#settings" + (focus ? "/" + focus : "");
    if (location.hash === h && window.renderSettings) window.renderSettings(focus || "");
    else location.hash = h.slice(1);
  };
  let SET_CUR = "";
  const SECTIONS = {
    quiet: () => openQuiet(), update: () => openUpdate(), groups: () => openGroups(), rules: () => openRules(),
    backup: () => openBackup(), face: () => openFace(), name: () => openName(), auto: () => openAuto(),
    sec: () => openSecurity(), key: () => openKey(),
  };
  window.renderSettings = async (focus) => {
    try { X = await api("/extras"); } catch {}
    const s = X.settings || {};
    const q = s.quiet || {};
    const opt = (k, ic, title, sub) => `<button class="sec-opt" data-s="${k}"><div class="tile xs">${icon(ic)}</div>
      <div class="sec-opt-text"><div class="sec-opt-title">${title}</div>${sub ? `<div class="sec-opt-sub">${sub}</div>` : ""}</div>${icon("chev", "chev")}</button>`;
    $("set-list").innerHTML = `<div class="sec-opts">
        ${opt("name", "users", "اسمك", s.ownerName || "")}
        ${opt("auto", "check", "التفعيل التلقائي", s.autoActivate === false ? "مقفل" : "مفعّل · " + (s.autoDays ? s.autoDays + " يوم" : "دائم"))}
        ${opt("quiet", "moonq", "أوقات الهدوء", q.on ? `مفعّل ${q.start} إلى ${q.end}` : "غير مفعّل")}
        ${opt("update", "rocket", "التحديث", (s.minVersion ? "أقل إصدار " + s.minVersion : "بدون إجبار") + (s.whatsNew && s.whatsNew.text ? " · ما الجديد " + s.whatsNew.version : ""))}
        ${opt("groups", "group", "المجموعات", (X.groups || []).length + " مجموعة")}
        ${opt("rules", "rule", "القواعد التلقائية", "")}
        ${opt("face", "face", "الدخول بـ " + window.BIO, X.passkeys ? "مسجّل ✓" : "غير مسجّل")}
        ${opt("sec", "shield", "الأمان", "")}
        ${opt("backup", "box", "النسخة الاحتياطية", "")}
        ${opt("key", "key", "المفتاح العام", "")}
      </div>`;
    document.querySelectorAll("#set-list .sec-opt").forEach((b) => b.onclick = () => openSection(b.dataset.s));
    const wide = matchMedia("(min-width: 1001px)").matches;
    const k = focus || (wide ? (SET_CUR || "name") : "");
    if (k && SECTIONS[k]) openSection(k);
    else { SET_CUR = ""; $("v-settings").classList.remove("detail"); $("set-pane").innerHTML = ""; markCur(); }
  };
  function markCur() { document.querySelectorAll("#set-list .sec-opt").forEach((b) => b.classList.toggle("on", b.dataset.s === SET_CUR)); }
  function openSection(k) {
    SET_CUR = k; markCur();
    SECTIONS[k]();
  }
  // رجوع داخل الصفحة: في الجوال يرجع للقائمة
  window.settingsBack = () => { SET_CUR = ""; $("v-settings").classList.remove("detail"); $("set-pane").innerHTML = ""; markCur(); window.scrollTo({ top: 0, behavior: "smooth" }); };
  async function openKey() {
    let key = "";
    try { key = (await api("/pubkey")).publicKey || ""; } catch { return toast("تعذّر جلب المفتاح", "bad"); }
    modal(`<div class="modal-head">${tile("key", "", "sm")}<h3>المفتاح العام</h3></div>
      <code class="key-val" id="k-val">${esc(key)}</code>
      <div class="modal-actions"><button class="btn btn-primary" id="k-copy">${icon("copy") || ""}نسخ المفتاح</button>${back}</div>`, "المفتاح العام");
    $("k-copy").onclick = () => copyText(key, "نُسخ المفتاح");
  }
  function openName() {
    modal(`<div class="modal-head">${tile("users", "", "sm")}<h3>اسمك</h3></div>
      <div class="field center"><input id="o-name" class="input center" value="${esc((X.settings || {}).ownerName || "")}" placeholder="رائد"></div>
      <div class="modal-actions"><button class="btn btn-primary" id="o-save">حفظ</button>${back}</div>`, "اسمك");
    $("o-save").onclick = async () => {
      try { await api("/settings", "POST", { ownerName: $("o-name").value }); X = await api("/extras"); toast("حُفظ ✓"); if (window.refreshTitle) refreshTitle(); renderSettings("name"); }
      catch (e) { toast(e.message, "bad"); }
    };
  }
  const back = `<button class="btn btn-soft back-btn" onclick="settingsBack()">رجوع</button>`;

  function openAuto() {
    const st = X.settings || {};
    modal(`<div class="modal-head">${tile("check", "", "sm")}<h3>التفعيل التلقائي</h3></div>
      <label class="switch-row"><span>كل جوال مربوط بدعوة وافقت عليها يتفعّل تلقائياً</span><input type="checkbox" id="a-on" ${st.autoActivate === false ? "" : "checked"}><i></i></label>
      <div class="field center"><label>المدة</label>${durationPicker(st.autoDays || 0)}</div>
      <div class="modal-actions"><button class="btn btn-primary" id="a-save">حفظ</button>${back}</div>`, "التفعيل التلقائي");
    const days = bindSeg("dur");
    $("a-save").onclick = async () => {
      try { await api("/settings", "POST", { autoActivate: $("a-on").checked, autoDays: days() }); toast("حُفظ ✓"); renderSettings(SET_CUR); }
      catch (e) { toast(e.message, "bad"); }
    };
  }
  function openQuiet() {
    const q = (X.settings && X.settings.quiet) || {};
    modal(`<div class="modal-head">${tile("moonq", "", "sm")}<h3>أوقات الهدوء</h3></div>
      <label class="switch-row"><span>تفعيل</span><input type="checkbox" id="q-on" ${q.on ? "checked" : ""}><i></i></label>
      <div class="two-col">
        <div class="field center"><label>من</label><input id="q-start" type="time" class="input center" value="${q.start || "00:00"}"></div>
        <div class="field center"><label>إلى</label><input id="q-end" type="time" class="input center" value="${q.end || "08:00"}"></div>
      </div>
      <div class="modal-actions"><button class="btn btn-primary" id="q-save">حفظ</button>${back}</div>`, "أوقات الهدوء");
    $("q-save").onclick = async () => {
      try { await api("/settings", "POST", { quiet: { on: $("q-on").checked, start: $("q-start").value, end: $("q-end").value } }); toast("حُفظ ✓"); loadExtras(); renderSettings(SET_CUR); }
      catch (e) { toast(e.message, "bad"); }
    };
  }
  function openUpdate() {
    const s = X.settings || {};
    const wn = s.whatsNew || {};
    modal(`<div class="modal-head">${tile("rocket", "", "sm")}<h3>التحديث</h3></div>
      <div class="field center"><label for="u-min">أقل إصدار مسموح</label><input id="u-min" class="input center mono" dir="ltr" value="${esc(s.minVersion) || ""}" placeholder="مثال 1.2"></div>
      <div class="divider"></div>
      <div class="field center"><label for="u-ver">ما الجديد: رقم الإصدار</label><input id="u-ver" class="input center mono" dir="ltr" value="${esc(wn.version) || ""}" placeholder="1.2"></div>
      <div class="field center"><label for="u-text">ما الجديد: النص</label><textarea id="u-text" class="input" rows="4" placeholder="كل سطر ميزة">${esc(wn.text) || ""}</textarea></div>
      <div class="modal-actions"><button class="btn btn-primary" id="u-save">حفظ</button>${back}</div>`, "التحديث");
    $("u-save").onclick = async () => {
      try { await api("/settings", "POST", { minVersion: $("u-min").value, whatsNew: { version: $("u-ver").value, text: $("u-text").value } }); toast("حُفظ ✓"); renderSettings(SET_CUR); }
      catch (e) { toast(e.message, "bad"); }
    };
  }
  const COLORS = [["mint", "أخضر"], ["gold", "ذهبي"], ["red", "أحمر"], ["blue", "أزرق"], ["violet", "بنفسجي"]];
  function openGroups() {
    const list = X.groups || [];
    const count = (g) => getLicenses().filter((l) => l.group_id === g.id).length;
    modal(`<div class="modal-head">${tile("group", "", "sm")}<h3>المجموعات</h3></div>
      <div class="sec-opts">${list.map((g) => `<button class="sec-opt" data-g="${g.id}"><div class="gdot ${g.color}"></div>
        <div class="sec-opt-text"><div class="sec-opt-title">${esc(g.name)}</div><div class="sec-opt-sub">${count(g)} شخص · القراءة التلقائية ${g.features && g.features.autoRead === false ? "مقفلة" : "مفتوحة"}${g.features && g.features.beta ? " · تجريبي" : ""}</div></div>${icon("chev", "chev")}</button>`).join("") || `<div class="log-empty">ما فيه مجموعات</div>`}</div>
      <div class="modal-actions"><button class="btn btn-primary" id="g-new">${icon("plus")}مجموعة جديدة</button>${back}</div>`, "المجموعات");
    $("g-new").onclick = () => editGroup(null);
    document.querySelectorAll(".sec-opt[data-g]").forEach((b) => b.onclick = () => editGroup(list.find((g) => g.id === b.dataset.g)));
  }
  function editGroup(g) {
    g = g || { name: "", color: "mint", features: { autoRead: true, beta: false } };
    modal(`<div class="modal-head">${tile("group", "", "sm")}<h3>${g.id ? "تعديل المجموعة" : "مجموعة جديدة"}</h3></div>
      <div class="field center"><label>الاسم</label><input id="g-name" class="input center" value="${esc(g.name)}"></div>
      <div class="field center"><label>اللون</label><div class="seg" id="g-color">${COLORS.map(([c, t]) => `<button class="seg-b ${c === g.color ? "on" : ""}" data-d="${c}"><i class="gdot ${c}"></i>${t}</button>`).join("")}</div></div>
      <label class="switch-row"><span>القراءة التلقائية على الساعة</span><input type="checkbox" id="g-auto" ${g.features.autoRead !== false ? "checked" : ""}><i></i></label>
      <label class="switch-row"><span>المزايا التجريبية</span><input type="checkbox" id="g-beta" ${g.features.beta ? "checked" : ""}><i></i></label>
      <div class="modal-actions"><button class="btn btn-primary" id="g-save">حفظ</button><button class="btn btn-soft" id="g-back">رجوع</button></div>
      ${g.id ? `<button class="btn btn-outline-red btn-sm wide" id="g-del">حذف المجموعة</button>` : ""}`, "المجموعة");
    const box = $("g-color");
    box.querySelectorAll(".seg-b").forEach((b) => b.onclick = () => { box.querySelectorAll(".seg-b").forEach((x) => x.classList.remove("on")); b.classList.add("on"); });
    $("g-back").onclick = openGroups;
    $("g-save").onclick = async () => {
      const color = (box.querySelector(".seg-b.on") || {}).dataset ? box.querySelector(".seg-b.on").dataset.d : "mint";
      try {
        await api("/groups", "POST", { id: g.id, name: $("g-name").value, color, features: { autoRead: $("g-auto").checked, beta: $("g-beta").checked } });
        X = await api("/extras"); toast("حُفظت ✓"); openGroups(); load();
      } catch (e) { toast(e.message, "bad"); }
    };
    if ($("g-del")) $("g-del").onclick = async () => {
      try { await api("/groups", "DELETE", { id: g.id }); X = await api("/extras"); toast("حُذفت"); openGroups(); load(); }
      catch (e) { toast(e.message, "bad"); }
    };
  }
  const RULE_KIND = { inactive: "ما فتح التطبيق", old_version: "على إصدار قديم", no_chatgpt: "ما سجّل دخول ChatGPT" };
  const RULE_ACT = { notify_owner: "نبّهني", remind_user: "ذكّره بإشعار", suspend: "أوقفه" };
  async function openRules() {
    let rules = [];
    try { rules = (await api("/rules")).rules || []; } catch {}
    modal(`<div class="modal-head">${tile("rule", "", "sm")}<h3>القواعد التلقائية</h3></div>
      <div class="sec-opts">${rules.map((r) => `<div class="rule-row ${r.enabled ? "" : "off"}">
        <div class="rule-text">إذا <b>${RULE_KIND[r.kind]}</b> ${r.kind === "old_version" ? "" : `<b>${r.days} يوم</b>`} ← <b>${RULE_ACT[r.action]}</b></div>
        <button class="pill" data-del="${r.id}">${icon("trash")}</button></div>`).join("") || `<div class="log-empty">ما فيه قواعد</div>`}</div>
      <div class="rule-new">
        <label>إذا</label>
        <select id="r-kind" class="input">${Object.entries(RULE_KIND).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select>
        <label>لمدة</label>
        <select id="r-days" class="input">${[1, 3, 7, 14, 30].map((d) => `<option value="${d}" ${d === 7 ? "selected" : ""}>${d} يوم</option>`).join("")}</select>
        <label>سوّ</label>
        <select id="r-act" class="input">${Object.entries(RULE_ACT).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select>
      </div>
      <div class="modal-actions"><button class="btn btn-primary" id="r-add">${icon("plus")}إضافة</button>${back}</div>`, "القواعد");
    $("r-add").onclick = async () => {
      try { await api("/rules", "POST", { kind: $("r-kind").value, days: $("r-days").value, action: $("r-act").value }); toast("أُضيفت ✓"); openRules(); }
      catch (e) { toast(e.message, "bad"); }
    };
    document.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
      try { await api("/rules", "DELETE", { id: b.dataset.del }); openRules(); } catch (e) { toast(e.message, "bad"); }
    });
  }
  function openBackup() {
    modal(`<div class="modal-head">${tile("box", "", "sm")}<h3>النسخة الاحتياطية</h3></div>
      <button class="btn btn-primary" id="b-exp">${icon("box")}تصدير نسخة</button>
      <label class="btn btn-soft file-btn">${icon("swap")}استيراد نسخة<input type="file" id="b-imp" accept="application/json,.json"></label>
      <div class="modal-actions one">${back}</div>`, "النسخة الاحتياطية");
    $("b-exp").onclick = async () => {
      try {
        const data = await api("/backup");
        const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `abofahad-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        toast("نُزّلت النسخة ✓");
      } catch (e) { toast(e.message, "bad"); }
    };
    $("b-imp").onchange = (ev) => {
      const f = ev.target.files[0];
      if (!f) return;
      confirmModal("استيراد النسخة؟", "يستبدل بيانات المستخدمين والإعدادات بالنسخة، وتبقى كلمة المرور والتحقق بخطوتين كما هي", "box", async () => {
        try {
          const backup = JSON.parse(await f.text());
          const r = await api("/restore", "POST", { backup });
          toast(`تم الاستيراد (${r.rows} سجل) ✓`); setTimeout(() => logout(), 1200);
        } catch (e) { toast(e.message || "ملف غير صحيح", "bad"); }
      });
    };
  }

  // ---------------------------------------------------------------- Face ID (Passkey)
  const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  const hasPasskey = () => !!(window.PublicKeyCredential && navigator.credentials);
  async function getAssertion(o) {
    const cred = await navigator.credentials.get({ publicKey: {
      challenge: unb64u(o.challenge), rpId: o.rpId, userVerification: "required", timeout: 60000,
      allowCredentials: (o.allow || []).map((id) => ({ type: "public-key", id: unb64u(id) })),
    } });
    return {
      id: b64u(cred.rawId),
      clientDataJSON: b64u(cred.response.clientDataJSON),
      authenticatorData: b64u(cred.response.authenticatorData),
      signature: b64u(cred.response.signature),
    };
  }
  async function openFace() {
    let list = [];
    try { list = (await api("/passkey/status")).passkeys || []; } catch {}
    modal(`<div class="modal-head">${tile("face", "", "sm")}<h3>الدخول بـ ${window.BIO}</h3></div>
      <div class="sec-opts">${list.map((p) => `<div class="rule-row"><div class="rule-text"><b>${esc(p.name)}</b> · ${fmtDate(p.created_at)}</div><button class="pill" data-pk="${p.id}">${icon("trash")}</button></div>`).join("")}</div>
      ${hasPasskey() ? `<button class="btn btn-primary" id="f-add">${icon("face")}تسجيل هذا الجهاز</button>` : ``}
      <div class="modal-actions one">${back}</div>`, "Face ID");
    if ($("f-add")) $("f-add").onclick = registerPasskey;
    document.querySelectorAll("[data-pk]").forEach((b) => b.onclick = async () => {
      try { await api("/passkey", "DELETE", { id: b.dataset.pk }); toast("حُذف"); openFace(); } catch (e) { toast(e.message, "bad"); }
    });
  }
  async function registerPasskey() {
    try {
      const o = await api("/passkey/register/options", "POST", {});
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: unb64u(o.challenge),
        rp: { id: o.rpId, name: "AboFahad" },
        user: { id: unb64u(o.userId), name: "owner", displayName: "AboFahad" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: { userVerification: "required", residentKey: "preferred" },
        excludeCredentials: (o.exclude || []).map((id) => ({ type: "public-key", id: unb64u(id) })),
        attestation: "none", timeout: 60000,
      } });
      const name = /iPhone/.test(navigator.userAgent) ? "iPhone" : /Mac/.test(navigator.userAgent) ? "Mac" : "جهازي";
      await api("/passkey/register/verify", "POST", {
        name, clientDataJSON: b64u(cred.response.clientDataJSON), attestationObject: b64u(cred.response.attestationObject),
      });
      toast("تم تسجيل " + window.BIO + " ✓"); openFace();
    } catch (e) { toast(e.name === "NotAllowedError" ? "أُلغي" : e.message, "bad"); }
  }
  // تأكيد قبل الأشياء الخطيرة (يناديه api() تلقائياً)
  window.faceConfirm = async () => {
    const o = await api("/passkey/confirm/options", "POST", {});
    if (o.none) return "";
    const a = await getAssertion(o);
    return (await api("/passkey/confirm/verify", "POST", a)).confirm;
  };
  // زر الدخول بـ Face ID في شاشة الدخول
  async function faceLogin() {
    $("login-err").textContent = "";
    try {
      const r1 = await fetch("/api/passkey/login/options", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const o = await r1.json();
      if (!r1.ok) throw new Error(o.error || "تعذّر");
      const a = await getAssertion(o);
      const r2 = await fetch("/api/passkey/login/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
      const d = await r2.json();
      if (!r2.ok) throw new Error(d.error || "تعذّر");
      setToken(d.token); showApp();
    } catch (e) { $("login-err").textContent = e.name === "NotAllowedError" ? "" : e.message; }
  }
  if ($("face-login")) {
    if (hasPasskey()) $("face-login").onclick = faceLogin;
    else $("face-login").classList.add("hidden");
  }

  // ---------------------------------------------------------------- المساعد الذكي
  let CHAT = [];
  window.openAssistant = () => {
    const on = X.integrations && X.integrations.assistant;
    modal(`<div class="modal-head">${tile("spark", "", "sm")}<h3>المساعد</h3></div>
      ${on ? "" : `<div class="setup-note">${icon("lock")}<div>يحتاج مفتاح ANTHROPIC_API_KEY في الخادم.</div></div>`}
      <div class="chat" id="chat">${CHAT.map(chatBubble).join("") || `<div class="chat-hints">
        <button class="pill">مين ما فتح التطبيق من أسبوع؟</button><button class="pill">فعّل كل الطلبات لمدة شهر</button><button class="pill">مين على إصدار قديم؟</button></div>`}</div>
      <div class="chat-input"><input id="chat-in" class="input" placeholder="اكتب طلبك…" ${on ? "" : "disabled"}><button class="btn btn-primary" id="chat-go" ${on ? "" : "disabled"}>${icon("send")}</button></div>`, "المساعد");
    const go = () => sendChat($("chat-in").value);
    $("chat-go").onclick = go;
    $("chat-in").onkeydown = (e) => { if (e.key === "Enter") go(); };
    document.querySelectorAll(".chat-hints .pill").forEach((p) => p.onclick = () => { if (on) sendChat(p.textContent); });
    scrollChat();
    if (on) setTimeout(() => $("chat-in") && $("chat-in").focus(), 50);
  };
  function scrollChat() { const c = $("chat"); if (c) requestAnimationFrame(() => { c.scrollTop = c.scrollHeight; }); }
  function chatBubble(m, i) {
    const acts = m.actions && m.actions.length
      ? `<div class="chat-acts">${m.actions.map((a) => `<div class="chat-act">${icon("check")}${esc(a.label)}</div>`).join("")}
         ${m.done ? `<div class="chat-done">تم التنفيذ ✓</div>` : `<div class="chat-btns"><button class="btn btn-primary btn-sm" onclick="runChat(${i})">نفّذ</button><button class="btn btn-soft btn-sm" onclick="skipChat(${i})">لا</button></div>`}</div>`
      : "";
    return `<div class="bubble ${m.role}">${esc(m.text).replace(/\n/g, "<br>")}${acts}</div>`;
  }
  async function sendChat(text) {
    text = (text || "").trim();
    if (!text) return;
    const history = CHAT.map((m) => ({ role: m.role, text: m.text }));
    CHAT.push({ role: "user", text });
    openAssistant();
    $("chat-in").disabled = true; $("chat-go").disabled = true;
    $("chat").insertAdjacentHTML("beforeend", `<div class="bubble assistant typing"><span class="typing-dots"><i></i><i></i><i></i></span></div>`);
    scrollChat();
    try {
      const r = await api("/assistant", "POST", { message: text, history });
      CHAT.push({ role: "assistant", text: r.reply || (r.actions.length ? "هذا اللي بسويه:" : "—"), actions: r.actions });
    } catch (e) { CHAT.push({ role: "assistant", text: e.message }); }
    openAssistant();
  }
  window.runChat = async (i) => {
    const m = CHAT[i];
    try { await api("/assistant/run", "POST", { actions: m.actions }); m.done = true; toast("تم ✓"); load(); }
    catch (e) { toast(e.message, "bad"); }
    openAssistant();
  };
  window.skipChat = (i) => { CHAT[i].actions = []; CHAT[i].text += "\n(أُلغي)"; openAssistant(); };

  hookPush();
})();
