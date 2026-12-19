// AboFahad — التصميم الجديد للوحة: الأقسام، صفوف المستخدمين ولوحة التفاصيل،
// طلبات الدعوة من الموقع، صفحة الدخول التفاعلية، والخلفية المتحركة.
(function () {
  const $ = (id) => document.getElementById(id);
  const icon = (n, c) => window.icon(n, c);
  const esc = window.esc;
  const first = (s) => ((s || "").trim().charAt(0) || "؟");
  const DAY = 86400000;

  // أيقونات نحتاجها هنا
  const MORE_ICONS = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M2.5 12S6 5.5 12 5.5c2 0 3.7.7 5.1 1.7M21.5 12S18 18.5 12 18.5c-2 0-3.7-.7-5.1-1.7"/><path d="M4 4l16 16"/>',
    swap: '<path d="M7 4 3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8"/>',
  };
  try { Object.assign(ICONS, MORE_ICONS); } catch {}

  // ---------------------------------------------------------------- المظهر
  function paintTheme() {
    const light = document.documentElement.dataset.theme === "light";
    const html = icon(light ? "moon" : "sun");
    ["theme-btn", "lg-theme"].forEach((id) => { const b = $(id); if (b) { b.innerHTML = html; b.title = light ? "الوضع الداكن" : "الوضع الفاتح"; } });
  }
  const origToggle = window.toggleTheme;
  window.toggleTheme = () => { origToggle && origToggle(); paintTheme(); };
  paintTheme();

  // ---------------------------------------------------------------- الأقسام
  const TITLES = { home: "", users: "المستخدمين", push: "الإشعارات", tf: "TestFlight", log: "السجل", settings: "الإعدادات", user: "" };
  function greeting() {
    const h = new Date().getHours();
    const name = ((window.getExtras && window.getExtras().settings) || {}).ownerName;
    return (h < 12 ? "صباح الخير" : "مساء الخير") + (name ? " يا " + name : "");
  }
  const parseHash = () => { const [k, arg] = (location.hash || "#home").slice(1).split("/"); return TITLES.hasOwnProperty(k) ? [k, arg ? decodeURIComponent(arg) : ""] : ["home", ""]; };
  window.refreshTitle = () => { if (parseHash()[0] === "home") $("page-title").textContent = greeting(); };
  function route() {
    const [k, arg] = parseHash();
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === "v-" + k));
    const navK = k === "user" ? "users" : k;
    document.querySelectorAll("#side-nav a").forEach((a) => a.classList.toggle("on", a.dataset.k === navK));
    const sf = $("sf-settings"); if (sf) sf.classList.toggle("on", k === "settings");
    $("page-title").textContent = TITLES[k] || (k === "home" ? greeting() : "");
    $("modal-root").innerHTML = "";
    // النوافذ داخل الصفحة: الإعدادات وصفحة المستخدم
    window.__pageHost = k === "settings" ? "set-pane" : k === "user" ? "u-pane" : null;
    if (k !== "user") { $("u-pane").innerHTML = ""; $("u-pane").classList.remove("on"); }
    if (k === "log") loadFullLog();
    if (k === "settings" && window.renderSettings) window.renderSettings(arg);
    if (k === "user") { $("u-pane").innerHTML = ""; $("u-pane").classList.remove("on"); window.renderUserPage(arg); }
    window.scrollTo({ top: 0 });
  }
  window.__pageOpened = (host) => {
    if (host.id === "set-pane") $("v-settings").classList.add("detail");
    if (!matchMedia("(min-width: 1001px)").matches) setTimeout(() => host.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  };
  window.__pageClose = (host) => {
    if (host.id === "u-pane") { host.innerHTML = ""; host.classList.remove("on"); return; }
    if (host.id === "set-pane" && window.renderSettings) window.renderSettings("");
  };
  window.addEventListener("hashchange", route);
  route();
  window.goTo = (k) => { if (location.hash === "#" + k) route(); else location.hash = k; };

  async function loadFullLog() {
    try {
      const r = await api("/log"); LOG_ALL = r.log || [];
      const list = LOG_ALL.filter((e) => LOG_F === "all" || logCat(e.action) === LOG_F), n = list.length;
      $("log-full").innerHTML = logRows(list) || `<div class="dsm log-empty">${LOG_ALL.length ? "ما فيه عمليات هنا" : "السجل فارغ"}</div>`;
      if ($("log-count")) $("log-count").textContent = n ? (n >= 200 ? "آخر 200 عملية" : n === 1 ? "عملية واحدة" : n + " عملية") : "";
      if ($("log-clear")) $("log-clear").disabled = !LOG_ALL.length;
    }
    catch (e) { toast(e.message, "bad"); }
  }
  window.loadFullLog = loadFullLog;
  let LOG_ALL = [], LOG_F = "all";
  const logCat = (a) => /^push/.test(a) ? "push"
    : /^(tf_|build|invite_|update)/.test(a) ? "tf"
    : /^(password|passkey|logout_all|log_clear|settings|backup|restore)/.test(a) ? "sec" : "users";
  document.querySelectorAll("#log-f .chip").forEach((c) => c.onclick = () => {
    LOG_F = c.dataset.lf;
    document.querySelectorAll("#log-f .chip").forEach((x) => x.classList.toggle("on", x === c));
    loadFullLog();
  });

  // التنبيهات الذكية: كل تنبيه يوديك لمكانه
  window.alertClick = (kind) => {
    if (kind === "issues") { goTo("home"); setTimeout(() => $("issues-card").scrollIntoView({ behavior: "smooth" }), 50); return; }
    if (kind === "pending") { goTo("home"); setTimeout(() => $("requests-card").scrollIntoView({ behavior: "smooth" }), 50); return; }
    if (kind === "invites") { goTo("home"); setTimeout(() => $("invites-card").scrollIntoView({ behavior: "smooth" }), 50); return; }
    if (kind === "queue") return openSettings("quiet");
    if (kind === "tf_error") { goTo("tf"); return; }
    goTo("users");
    const chip = document.querySelector('.chip[data-f="active"]'); if (chip) chip.click();
  };

  // ---------------------------------------------------------------- صفوف المستخدمين
  const isOnline = (l) => l.last_seen && Date.now() - l.last_seen < 3 * 60000;
  window.licCard = (l) => {
    const active = l.status === "active";
    const latest = (window.getLicenses() || []).reduce((m, x) => (x.version && cmpVer(x.version, m) > 0 ? x.version : m), "");
    const old = l.version && latest && cmpVer(l.version, latest) < 0;
    const dev = (l.info && l.info.model) || "—";
    const seen = l.last_seen ? relTime(l.last_seen) : "—";
    const issues = (l.issues || []).filter((x) => !x.soft);
    const flags = [
      `<span class="badge ${active ? "active" : "revoked"}">${active ? "فعّال" : "موقوف"}</span>`,
      l.version ? `<span class="badge ${old ? "old" : "ver"}"><bdi>v${esc(l.version)}</bdi></span>` : "",
      window.getNotifyId() === l.id ? `<span class="badge active">${icon("bell")}</span>` : "",
      issues.length ? `<span class="badge revoked">مشكلة</span>` : "",
      window.cardBadges ? window.cardBadges(l) : "",
    ].join("");
    const grp = (window.groupName && window.groupName(l)) || "";
    return `<button type="button" class="urow ${active ? "" : "off"}" onclick="openUser('${l.id}')">
      <div class="avatar ${active ? "" : "red"}">${esc(first(l.name))}</div>
      <div class="col"><span class="nm">${esc(l.name) || "بدون اسم"}${isOnline(l) ? '<i class="online" title="متصل الحين"></i>' : ""}</span>
        <small>${l.code ? `<span class="ucode">${esc(l.code)}</span>` : `<bdi>${esc(l.device)}</bdi>`}${grp ? " · " + esc(grp) : ""}</small></div>
      <div class="col h1"><small>الجهاز</small><span>${esc(dev)}</span></div>
      <div class="col h1 h2"><small>آخر ظهور</small><span>${esc(seen)}</span></div>
      <div class="flags">${flags}</div>
    </button>`;
  };

  // ---------------------------------------------------------------- صفحة المستخدم
  window.openUser = (id) => goTo("user/" + encodeURIComponent(id));
  window.closeUser = () => goTo("users");
  function renderUserPage(id) {
    const all = window.getLicenses() || [];
    const l = all.find((x) => x.id === id);
    if (!l) { if (all.length) goTo("users"); return; }
    const active = l.status === "active";
    const i = l.info || {}, h = l.health || {};
    const exp = l.expires_at ? (l.expires_at <= Date.now() ? "انتهت المدة" : `باقي ${Math.ceil((l.expires_at - Date.now()) / DAY)} يوم`) : (l.expired ? "انتهت المدة" : "دائم");
    const watch = i.watch ? esc(i.watch) : (h.watchPaired === false ? "ما عنده ساعة مربوطة" : "—");
    const btn = (ic, t, js, cls) => `<button type="button" class="act ${cls || ""}" onclick="${js}">${icon(ic)}<span>${t}</span></button>`;
    const isNotify = window.getNotifyId() === id;
    const pending = l.status === "pending";
    const stTxt = active ? "فعّال" : pending ? "بانتظار التفعيل" : "موقوف", stCls = active ? "active" : pending ? "old" : "revoked";
    $("page-title").textContent = l.name || "بدون اسم";
    $("u-head").innerHTML = `
      <button type="button" class="u-back" onclick="goTo('users')">${icon("chev")}<span>المستخدمين</span></button>
      <div class="u-id"><div class="avatar ${active ? "" : pending ? "gold" : "red"}">${esc(first(l.name))}</div>
        <b class="u-name">${esc(l.name) || "بدون اسم"}</b><div class="u-tags">${l.code ? `<span class="ucode">${esc(l.code)}</span>` : ""}<span class="badge ${stCls}">${stTxt}</span>
        ${isOnline(l) ? `<span class="badge active">متصل الحين</span>` : ""}</div></div>`;
    $("u-main").innerHTML = `
      ${window.cardIssues ? window.cardIssues(l) : ""}
      <section class="card u-card"><h2 class="sec-title">المعلومات</h2>
      <div class="kv">
        <div><small>المدة</small><b>${exp}</b></div>
        <div><small>المجموعة</small><b>${esc((window.groupName && window.groupName(l)) || "—")}</b></div>
        <div><small>الإصدار</small><b>${l.version ? "<bdi>v" + esc(l.version) + "</bdi>" : "—"}</b></div>
        <div><small>آخر ظهور</small><b>${l.last_seen ? relTime(l.last_seen) : "—"}</b></div>
        <div class="w"><small>الجوال</small><b>${i.model ? esc(i.model) + (i.ios ? " · iOS " + esc(i.ios) : "") : "—"}</b></div>
        <div class="w"><small>الساعة</small><b>${watch}</b></div>
        ${l.email ? `<div class="w"><small>البريد الإلكتروني</small><b dir="ltr">${esc(l.email)}</b></div>` : ""}
        <div class="w"><small>تفعّل</small><b>${l.activated_at ? fmtDate(l.activated_at) : "—"}</b></div>
        <div class="w"><small>الموافقة على الخصوصية والشروط</small><b>${l.consent ? [l.consent.site ? "من الموقع " + fmtDate(l.consent.site) : "", l.consent.app ? "من التطبيق " + fmtDate(l.consent.app) : ""].filter(Boolean).join(" · ") : "لم تُسجّل"}</b></div>
        <div class="w"><small>رقم الجهاز</small><b dir="ltr" class="copy" onclick="copyText('${l.device}','نُسخ رقم الجهاز')">${esc(l.device)}</b></div>
      </div></section>
      <section class="card u-card"><h2 class="sec-title">الإجراءات</h2>
      <div class="dsec">تواصل</div>
      <div class="acts">
        ${btn("send", "رسالة", `openMessage('${id}')`)}
        ${active ? btn("rocket", "ذكّره بالتحديث", `remind('${id}')`, "gold") : ""}
        ${active && !isNotify ? btn("bell", "جهاز الإشعارات", `setNotify('${id}')`) : ""}
      </div>
      <div class="dsec">الحساب</div>
      <div class="acts">
        ${btn("clock", "المدة", `openExpiry('${id}')`)}
        ${btn("group", "المجموعة", `openGroupPick('${id}')`)}
        ${btn("pen", "تعديل الاسم", `editLic('${id}')`)}
        ${btn("swap", "نقل لجوال جديد", `editLic('${id}')`)}
        ${btn("tool", "الدعم عن بعد", `openSupport('${id}')`)}
        ${btn("link", "الربط بدعوة", `openLinkInvite('${id}')`)}
        ${l.email ? btn("x", "فك الربط", `unlinkInvite('${id}')`) : ""}
      </div>
      <div class="dsec">خطر</div>
      <div class="acts">
        ${pending ? btn("check", "تفعيل", `approve('${id}')`) + btn("x", "رفض", `reject('${id}')`, "red")
          : (active ? btn("pause", "إيقاف", `setStatus('${id}','revoke')`, "gold") : btn("play", "تفعيل", `setStatus('${id}','enable')`)) + btn("trash", "حذف", `del('${id}')`, "red")}
      </div></section>`;
  }
  window.renderUserPage = renderUserPage;
  // آخر خانة عريضة لو عددها فردي تاخذ السطر كامل، عشان ما يبقى فراغ
  const fixKv = () => { const ws = [...document.querySelectorAll("#u-main .kv .w")]; ws.forEach((w) => w.classList.remove("full")); if (ws.length % 2) ws[ws.length - 1].classList.add("full"); };
  const _rup = renderUserPage;
  window.renderUserPage = (id) => { _rup(id); fixKv(); };

  // ربط المستخدم بدعوته: ينحط اسمه وإيميله (للمستخدم الجديد اللي ما عرف الخادم مين هو)
  window.unlinkInvite = (id) => {
    const l = (window.getLicenses() || []).find((x) => x.id === id) || {};
    window.confirmModal("فك الربط؟", `يرجع هذا الجوال «مستخدم جديد» بانتظار التفعيل وترجع دعوة ${esc(l.name || l.email || "")} متاحة لصاحبها`, "x", async () => {
      try { await api("/unlink-invite", "POST", { id }); toast("انفك الربط ✓"); await load(); window.renderUserPage(id); }
      catch (e) { toast(e.message, "bad"); }
    });
  };
  window.openLinkInvite = async (id) => {
    let list = [];
    try { list = (await api("/invites/all")).invites || []; } catch (e) { return toast(e.message, "bad"); }
    const l = (window.getLicenses() || []).find((x) => x.id === id) || {};
    const free = list.filter((x) => !x.license_id || x.license_id === id);
    modal(`<div class="modal-head">${window.tile("link", "", "sm")}<h3>الربط بدعوة</h3></div>
      ${free.length ? `<div class="sec-opts">${free.map((x) => `<button class="sec-opt ${x.email === l.email ? "on" : ""}" data-e="${esc(x.email)}">
          <div class="avatar gold">${esc(first(x.name || x.email))}</div>
          <div class="sec-opt-text"><div class="sec-opt-title">${esc(x.name || "بدون اسم")}</div><div class="sec-opt-sub"><bdi>${esc(x.email)}</bdi></div></div>${icon("chev", "chev")}</button>`).join("")}</div>`
        : `<div class="log-empty">ما فيه دعوات بدون ربط</div>`}
      <div class="modal-actions one"><button class="btn btn-soft" onclick="closeModal()">إلغاء</button></div>`, "الربط بدعوة");
    document.querySelectorAll("#u-pane .sec-opt[data-e]").forEach((b) => b.onclick = async () => {
      try { const r = await api("/link-invite", "POST", { id, email: b.dataset.e }); toast(`انربط ${r.name || ""} ✓`); closeModal(); load(); }
      catch (e) { toast(e.message, "bad"); }
    });
  };

  // ---------------------------------------------------------------- طلبات التفعيل (مع علامة الدعوة من الموقع)
  window.reqCard = (l) => {
    const when = l.issued_at ? relTime(l.issued_at) : "";
    const meta = [l.email ? `<span class="mail">${esc(l.email)}</span>` : "", l.info && l.info.model ? esc(l.info.model) : "", when].filter(Boolean).join(" · ");
    return `<div class="inv-row">
      <div class="avatar gold">${esc(first(l.name))}</div>
      <div class="who"><b>${esc(l.name) || "بدون اسم"}${l.code ? `<span class="ucode">${esc(l.code)}</span>` : ""}${l.invited ? `<span class="badge inv">${icon("check")}دعوته من الموقع</span>` : ""}</b><small>${meta}</small></div>
      <div class="acts2"><button type="button" class="mini no" onclick="reject('${l.id}')">رفض</button><button type="button" class="mini ok" onclick="approve('${l.id}')">تفعيل</button></div>
    </div>`;
  };

  // ---------------------------------------------------------------- طلبات الدعوة من الموقع
  async function loadInvites() {
    let list = [];
    try { list = (await api("/invites")).invites || []; } catch { return; }
    const pending = list.filter((x) => x.status === "pending");
    const card = $("invites-card");
    card.classList.toggle("hidden", !pending.length);
    $("inv-count").textContent = pending.length || "";
    $("invites").innerHTML = pending.map((x) => `<div class="inv-row">
        <div class="avatar gold">${esc(first(x.name))}</div>
        <div class="who"><b>${esc(x.name)}</b><small><span class="mail">${esc(x.email)}</span> · ${relTime(x.created_at)}${x.consent_at ? " · وافق على الشروط" : ""}</small></div>
        <div class="acts2"><button type="button" class="mini no" onclick="inviteNo('${x.id}')">رفض</button>
        <button type="button" class="mini ok" onclick="inviteOk('${x.id}', this)">موافقة وإرسال الدعوة</button></div>
      </div>`).join("");
    navCount("home", pending.length);
  }
  window.inviteOk = async (id, b) => {
    if (b) b.disabled = true;
    try { await api("/invites/approve", "POST", { id }); toast("أُرسلت الدعوة ✓"); loadInvites(); if (window.loadExtras) window.loadExtras(); }
    catch (e) { toast(e.message, "bad"); if (b) b.disabled = false; }
  };
  window.inviteNo = (id) => confirmModal("رفض طلب الدعوة؟", "", "x", async () => {
    try { await api("/invites/reject", "POST", { id }); toast("رُفض الطلب"); loadInvites(); } catch (e) { toast(e.message, "bad"); }
  });

  function navCount(k, n) { const el = $("nav-n-" + k); if (!el) return; el.textContent = n || ""; el.classList.toggle("hidden", !n); }

  // بعد كل تحميل: الدعوات + عدّاد الطلبات على القائمة
  const origExtras = window.loadExtras;
  const WD = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
  function renderWeek() {
    const w = (window.getExtras && window.getExtras().week) || null;
    if (!w) return;
    const max = Math.max(1, ...w.days.map((d) => d.n));
    $("wk").innerHTML = w.days.map((d, i) => `<div><i class="${d.n ? "" : "zero"}" style="height:${d.n ? Math.max(8, d.n / max * 56) : 4}px;animation-delay:${i * 60}ms" title="${d.n}"></i><small>${WD[d.wd]}</small></div>`).join("");
    const act = (window.getLicenses() || []).filter((l) => l.status === "active").length;
    $("wk-n").textContent = `${w.unique} من ${act}`;
  }
  // الأرقام تعدّ من الصفر أول مرة
  let counted = false;
  function countUp() {
    if (counted) return; counted = true;
    document.querySelectorAll(".bstat b").forEach((el) => {
      const to = parseInt(el.textContent, 10) || 0; let st = null;
      const step = (ts) => { st ??= ts; const p = Math.min(1, (ts - st) / 900); el.textContent = Math.round(to * (1 - (1 - p) ** 3)); if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }
  window.loadExtras = async () => {
    countUp();
    if (origExtras) await origExtras();
    renderWeek();
    window.refreshTitle();
    loadInvites();
    navCount("users", (window.getLicenses() || []).filter((l) => l.status === "pending").length);
    paintTheme();
    const [k, arg] = parseHash();
    if (k === "user") window.renderUserPage(arg);
  };

  // معاينة الإشعار
  const pb = $("push-body");
  if (pb) pb.addEventListener("input", () => { $("np-text").textContent = pb.value || pb.placeholder; });

  // ---------------------------------------------------------------- صفحة الدخول
  const pw = $("login-pw"), eye = $("lg-eye");
  eye.innerHTML = icon("eye");
  eye.onclick = () => {
    const show = pw.type === "password";
    pw.type = show ? "text" : "password";
    eye.innerHTML = icon(show ? "eyeoff" : "eye");
    eye.setAttribute("aria-label", show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور");
    pw.focus();
  };
  const caps = (e) => { if (e.getModifierState) $("lg-caps").classList.toggle("on", e.getModifierState("CapsLock")); };
  pw.addEventListener("keydown", caps); pw.addEventListener("keyup", caps);
  pw.addEventListener("blur", () => $("lg-caps").classList.remove("on"));
  // هزّة لما يطلع خطأ
  new MutationObserver(() => {
    if (!$("login-err").textContent) return;
    const b = $("lg-pw"); b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake");
  }).observe($("login-err"), { childList: true, characterData: true, subtree: true });
  // زر Face ID يطلع بس إذا كان مسجّل
  (async () => {
    try {
      const r = await fetch("/api/passkey/available").then((x) => x.json());
      if (r.available && window.PublicKeyCredential) {
        $("face-login").classList.remove("hidden");
        $("lg-or").classList.remove("hidden");
        $("login-btn").className = "btn btn-soft btn-lg";
      }
    } catch {}
  })();

  // ---------------------------------------------------------------- الخلفية التفاعلية
  const cv = $("bg"), ctx = cv.getContext("2d"), glow = $("glowfx");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let W = 0, H = 0, t = 0;
  const p = { x: -9999, y: -9999, tx: -9999, ty: -9999, px: 0, py: 0 };
  function size() { const d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); }
  const rootEl = document.documentElement;
  function draw() {
    ctx.clearRect(0, 0, W, H);
    p.x += (p.tx - p.x) * .08; p.y += (p.ty - p.y) * .08;
    const nx = p.tx > -9000 ? p.tx / W - .5 : 0, ny = p.ty > -9000 ? p.ty / H - .5 : 0;
    p.px += (nx - p.px) * .05; p.py += (ny - p.py) * .05;
    const c = getComputedStyle(rootEl).getPropertyValue("--mint-rgb").trim() || "95,224,192";
    const light = rootEl.dataset.theme === "light";
    for (let i = 0; i < 24; i++) {
      const k = i / 23, dp = .4 + k * .9, ox = p.px * 60 * dp, oy = p.py * 40 * dp;
      ctx.beginPath();
      for (let s = 0; s <= 60; s++) {
        const u = s / 60;
        let x = -W * .1 + u * W * 1.2 + ox;
        let y = H * (-.15 + k * .85) + Math.sin(u * 3.2 + k * 2.4 + t * .35) * 26 * (.5 + k) + u * u * H * .35 * (1 - k) + oy;
        const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
        if (d < 180) { const f = (1 - d / 180) ** 2 * 34; y += dy / (d || 1) * f; x += dx / (d || 1) * f * .5; }
        s ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.strokeStyle = `rgba(${c},${(light ? .12 : .08) + .08 * Math.sin(k * 6 + t * .6) ** 2})`;
      ctx.lineWidth = 1; ctx.stroke();
    }
    t += .016;
    if (!reduce) requestAnimationFrame(draw);
  }
  size(); addEventListener("resize", () => { size(); if (reduce) draw(); }); draw();
  const stage = $("lg-stage"), lgIcon = $("lg-icon");
  function move(x, y) {
    p.tx = x; p.ty = y;
    glow.style.left = x + "px"; glow.style.top = y + "px";
    if (!$("login").classList.contains("hidden")) {
      const r = stage.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const near = Math.hypot(x - cx, y - cy) < 170;
      stage.classList.toggle("hot", near);
      lgIcon.style.transform = `rotateY(${(x - cx) / r.width * 18}deg) rotateX(${-(y - cy) / r.height * 18}deg) translateZ(${near ? 14 : 0}px)`;
    }
  }
  addEventListener("pointermove", (e) => move(e.clientX, e.clientY));
  addEventListener("pointerdown", (e) => move(e.clientX, e.clientY));
  document.addEventListener("pointerleave", () => { p.tx = p.ty = -9999; stage.classList.remove("hot"); lgIcon.style.transform = ""; });
})();
