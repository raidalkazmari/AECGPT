// AboFahad — التصميم الجديد للرئيسية: بطاقات الأرقام، منحنى النشاط، الإصدارات، صحة الأجهزة،
// TestFlight، آخر المستخدمين، والمجموعات. كل الأرقام من بياناتك الحقيقية.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = window.esc, icon = (n) => window.icon(n);
  const DAY = 86400000, RIYADH = 3 * 3600000;
  const WD = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
  const riyadhDay = (ms) => new Date(ms + RIYADH).toISOString().slice(0, 10);
  const cmp = (a, b) => {
    const pa = String(a || "").split(".").map((n) => parseInt(n, 10) || 0), pb = String(b || "").split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1; }
    return 0;
  };
  const OR = "#F08A4B", VI = "#8B7CF6", GR = "#9BE36D";

  // ---------------------------------------------------------------- منحنى النشاط
  function chart(days, joined) {
    const box = $("dchart"); if (!box) return;
    const narrow = box.clientWidth < 500;
    const W = 640, H = narrow ? 260 : 220, L = narrow ? 52 : 30, R = narrow ? 26 : 8, T = 12, B = narrow ? 40 : 28;
    const A = days.map((d) => d.n), J = days.map((d) => joined[d.day] || 0);
    const max = Math.max(4, ...A, ...J), step = Math.ceil(max / 4);
    const top = step * 4;
    const x = (i) => W - R - i * (W - L - R) / (days.length - 1);
    const y = (v) => T + (H - T - B) * (1 - v / top);
    const line = (arr) => arr.map((v, i) => [x(i), y(v)]).reduce((d, p, i, a) => {
      if (!i) return `M${p[0]},${p[1]}`;
      const q = a[i - 1], cx = (q[0] + p[0]) / 2;
      return d + ` C${cx},${q[1]} ${cx},${p[1]} ${p[0]},${p[1]}`;
    }, "");
    const area = (arr) => line(arr) + ` L${x(arr.length - 1)},${H - B} L${x(0)},${H - B} Z`;
    let g = "";
    for (let v = 0; v <= top; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L - 8}" y="${y(v) + 4}" class="gt" text-anchor="end">${v}</text>`;
    const many = days.length > 7, lbl = (d) => many ? String(+d.day.slice(8)) + "/" + String(+d.day.slice(5, 7)) : WD[d.wd];
    const every = many ? (narrow ? 7 : 5) : 1;
    days.forEach((d, i) => { if ((days.length - 1 - i) % every === 0) g += `<text x="${x(i)}" y="${H - 6}" class="gt" text-anchor="middle">${lbl(d)}</text>`; });
    const cw = (W - L - R) / (days.length - 1);
    const hits = days.map((d, i) => `<rect x="${x(i) - cw / 2}" y="0" width="${cw}" height="${H - B}" fill="transparent" data-i="${i}"/>`).join("");
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}">
      <defs><linearGradient id="dga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${OR}" stop-opacity=".42"/><stop offset="1" stop-color="${OR}" stop-opacity="0"/></linearGradient>
      <linearGradient id="dgb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${VI}" stop-opacity=".32"/><stop offset="1" stop-color="${VI}" stop-opacity="0"/></linearGradient></defs>
      ${g}<path d="${area(A)}" fill="url(#dga)"/><path d="${area(J)}" fill="url(#dgb)"/>
      <path d="${line(A)}" fill="none" stroke="${OR}" stroke-width="2.2"/><path d="${line(J)}" fill="none" stroke="${VI}" stroke-width="2.2"/>
      <line id="dc-v" x1="0" x2="0" y1="${T}" y2="${H - B}" class="gv" opacity="0"/><circle id="dc-p" r="5.5" class="gp" opacity="0"/>${hits}</svg>
      <div class="dtip" id="dc-tip"></div>`;
    const tip = $("dc-tip"), v = $("dc-v"), p = $("dc-p"), svg = box.querySelector("svg");
    const show = (i) => {
      const px = x(i), py = y(A[i]);
      v.setAttribute("x1", px); v.setAttribute("x2", px); v.setAttribute("opacity", 1);
      p.setAttribute("cx", px); p.setAttribute("cy", py); p.setAttribute("opacity", 1);
      tip.innerHTML = `${many ? WD[days[i].wd] + " " + lbl(days[i]) : WD[days[i].wd]}<b>${A[i]} فتحوا التطبيق</b>${J[i] ? `${J[i]} انضموا` : ""}`;
      const r = svg.getBoundingClientRect(), k = r.width / W;
      tip.style.left = Math.min(r.width - 140, Math.max(0, px * k - 70)) + "px";
      tip.style.top = Math.max(0, py * k - 70) + "px";
      tip.classList.add("on");
    };
    box.querySelectorAll("rect[data-i]").forEach((rc) => { rc.onmouseenter = () => show(+rc.dataset.i); rc.onclick = () => show(+rc.dataset.i); });
    svg.onmouseleave = () => { tip.classList.remove("on"); v.setAttribute("opacity", 0); p.setAttribute("opacity", 0); };
  }

  // ---------------------------------------------------------------- الإصدارات (حلقات)
  function versions(act) {
    const count = {};
    act.forEach((l) => { const k = l.version || "—"; count[k] = (count[k] || 0) + 1; });
    const keys = Object.keys(count).filter((k) => k !== "—").sort((a, b) => cmp(b, a));
    const latest = keys[0];
    const rows = [];
    if (keys[0]) rows.push([`v${keys[0]}`, count[keys[0]], OR]);
    if (keys[1]) rows.push([`v${keys[1]}`, count[keys[1]], VI]);
    const rest = keys.slice(2).reduce((s, k) => s + count[k], 0) + (count["—"] || 0);
    if (rest) rows.push(["أقدم", rest, GR]);
    const total = act.length || 1;
    $("dver-latest").textContent = latest ? "v" + latest : "—";
    $("dver-list").innerHTML = rows.map(([n, c, col]) => `<div><i style="background:${col}"></i><p><bdi>${esc(n)}</bdi><small>${c} ${c === 1 ? "جهاز" : "أجهزة"}</small></p>
      <span class="dpct" style="background:${col}24;color:${col}">${Math.round(c / total * 100)}%</span></div>`).join("") || `<div class="dsm">ما فيه أجهزة مفعّلة</div>`;
    const S = 190, c = S / 2, radii = [80, 61, 42];
    let h = `<svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">`;
    radii.forEach((r, i) => {
      const row = rows[i], len = 2 * Math.PI * r, frac = row ? Math.max(.03, row[1] / total) * .999 : 0;
      h += `<circle cx="${c}" cy="${c}" r="${r}" class="dtrack" fill="none" stroke-width="12"/>`;
      // الطرف الدائري يزيد القوس نص سماكته من كل جهة، فنطرحها عشان الرسم يطابق النسبة
      const full = frac >= .99, d = full ? len : Math.max(.01, len * frac - 12);
      if (row) h += `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${row[2]}" stroke-width="12" stroke-linecap="${full ? "butt" : "round"}" stroke-dasharray="${d} ${len}" transform="rotate(-90 ${c} ${c})"${full ? "" : ` stroke-dashoffset="-6"`}><animate attributeName="stroke-dasharray" from="0 ${len}" to="${d} ${len}" dur=".9s" fill="freeze"/></circle>`;
    });
    $("ddonut").innerHTML = h + "</svg>";
  }

  // ---------------------------------------------------------------- صحة الأجهزة
  function health(act) {
    const bad = act.filter((l) => (l.issues || []).some((i) => !i.soft)).length;
    const ok = act.length - bad, pct = act.length ? Math.round(ok / act.length * 100) : 0;
    $("dh-pct").textContent = act.length ? pct + "%" : "";
    $("dh-word").textContent = !act.length ? "—" : pct >= 90 ? "ممتاز" : pct >= 70 ? "جيد" : "يحتاج متابعة";
    $("dh-ok").style.flex = ok || (act.length ? 0 : 1); $("dh-bad").style.flex = bad;
    $("dh-ok").parentElement.dataset.lv = !act.length ? "none" : pct >= 90 ? "good" : pct >= 70 ? "mid" : "low";
  }

  // ---------------------------------------------------------------- آخر المستخدمين
  const ST = { active: ["فعّال", "ok"], pending: ["بانتظار التفعيل", "wait"], revoked: ["موقوف", "off"] };
  const AV = ["or", "vi", "gr", "mint", "red"];
  function users(list) {
    const rows = [...list].sort((a, b) => (b.last_seen || b.issued_at || 0) - (a.last_seen || a.issued_at || 0)).slice(0, 6);
    $("durows").innerHTML = rows.map((l, i) => {
      const st = ST[l.status] || [l.status, "off"];
      return `<tr onclick="openUser('${l.id}')"><td><div class="dwho"><span class="dav ${AV[i % AV.length]}">${esc((l.name || "؟").trim().charAt(0))}</span>
        <span><b>${esc(l.name) || "بدون اسم"}</b><small><bdi>${esc(l.code || "")}</bdi></small></span></div></td>
        <td>${esc((l.info && l.info.model) || "—")}</td><td>${l.last_seen ? relTime(l.last_seen) : "—"}</td>
        <td><bdi>${l.version ? "v" + esc(l.version) : "—"}</bdi></td><td><span class="dst ${st[1]}">${st[0]}</span></td></tr>`;
    }).join("") || `<tr><td colspan="5" class="dsm">ما فيه مستخدمين للحين</td></tr>`;
  }

  // ---------------------------------------------------------------- المجموعات
  function groups(list, X) {
    const gs = X.groups || [], tot = list.filter((l) => l.status !== "pending").length || 0;
    const COL = { mint: GR, gold: OR, red: "#FF6B74", blue: "#7CB8FF", violet: VI };
    const inG = list.filter((l) => l.group_id && gs.some((g) => g.id === l.group_id)).length;
    $("dg-n").innerHTML = `${inG} <span>من ${tot}</span>`;
    $("dg-list").innerHTML = gs.map((g) => {
      const n = list.filter((l) => l.group_id === g.id).length;
      return `<div class="dplan"><div class="t">${esc(g.name)}<small>${n} من ${tot}</small></div><div class="dprog"><i style="flex:${n};background:${COL[g.color] || VI}"></i><i class="rest" style="flex:${Math.max(0, tot - n) || (n ? 0 : 1)}"></i></div></div>`;
    }).join("") || `<div class="dsm" style="margin-top:8px">ما فيه مجموعات</div>`;
  }

  // ---------------------------------------------------------------- TestFlight
  async function tf() {
    let s = {};
    try { s = await api("/tf/status"); } catch {}
    if (!s.configured) { $("dtf-seats").innerHTML = `<span class="dsm">غير مربوط</span>`; return; }
    $("dtf-seats").innerHTML = `${s.seats == null ? "—" : s.seats} <span>من 100</span>`;
    $("dtf-m").textContent = s.members ?? "—"; $("dtf-m2").textContent = s.members != null ? `${s.members} في الفريق` : "—";
    $("dtf-p").textContent = s.pending ?? "—"; $("dtf-p2").textContent = s.pending != null ? (s.pending === 1 ? "دعوة واحدة" : `${s.pending} دعوات`) : "—";
    try {
      const b = await api("/build/status");
      if (b.build) $("dtf-build").textContent = `آخر بناء #${b.build.index || ""}`;
    } catch {}
  }

  async function render() {
    const list = window.getLicenses() || [], X = (window.getExtras && window.getExtras()) || {};
    if (!$("dchart")) return;
    const act = list.filter((l) => l.status === "active");
    const now = Date.now();
    const newWeek = list.filter((l) => l.activated_at && now - l.activated_at < 7 * DAY).length;
    $("ds-active").innerHTML = newWeek ? `<em>+${newWeek}</em> هذا الأسبوع` : "هذا الأسبوع";
    $("dd-active").textContent = newWeek ? "↑ " + newWeek : "";
    $("dd-active").style.display = newWeek ? "" : "none";
    if (X.week) {
      const joined = {};
      list.forEach((l) => { if (l.activated_at) { const d = riyadhDay(l.activated_at); joined[d] = (joined[d] || 0) + 1; } });
      const M = SPAN === 30 && X.month ? X.month : X.week;
      $("wk-n").innerHTML = `${M.unique} <span>من ${act.length}</span>`;
      const lab = document.querySelector("#wk-n") && document.querySelector("#wk-n").previousElementSibling;
      if (lab && lab.dataset.base === undefined) lab.dataset.base = lab.textContent;
      if (lab) lab.textContent = SPAN === 30 ? "فتحوا التطبيق في آخر 30 يوم" : lab.dataset.base;
      chart(M.days, joined);
    }
    versions(act); health(act); users(list); groups(list, X);
    try { const r = await api("/invites"); $("st-invites").textContent = (r.invites || []).filter((x) => x.status === "pending").length; } catch {}
    tf();
  }

  let SPAN = 7;
  try { SPAN = +localStorage.getItem("abofahad_span") === 30 ? 30 : 7; } catch {}
  const paintSeg = () => document.querySelectorAll("#dseg button").forEach((b) => b.classList.toggle("on", +b.dataset.span === SPAN));
  document.querySelectorAll("#dseg button").forEach((b) => b.onclick = () => {
    SPAN = +b.dataset.span; paintSeg(); try { localStorage.setItem("abofahad_span", SPAN); } catch {} render();
  });
  paintSeg();

  const orig = window.loadExtras;
  window.loadExtras = async () => { if (orig) await orig(); render(); };
})();
