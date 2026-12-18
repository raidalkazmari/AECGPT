// AboFahad — قائمة منسدلة بتصميم اللوحة بدل قائمة المتصفح الرمادية.
// القائمة الأصلية تبقى مخفية وتحمل القيمة، فكل الكود القديم اللي يقرأ .value يشتغل مثل ما هو.
(function () {
  const CHEV = '<svg class="ico" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let openDd = null;

  function close(dd) { if (!dd) return; dd.classList.remove("open", "up"); if (openDd === dd) openDd = null; }
  function label(sel) { const o = sel.options[sel.selectedIndex]; return o ? o.textContent : ""; }

  function enhance(sel) {
    if (sel.dataset.dd) return;
    sel.dataset.dd = "1";
    sel.classList.add("dd-native");
    sel.tabIndex = -1;
    const dd = document.createElement("div");
    dd.className = "dd";
    dd.innerHTML = `<button type="button" class="dd-btn" aria-haspopup="listbox"><span class="dd-v"></span>${CHEV}</button><div class="dd-list" role="listbox"></div>`;
    sel.after(dd);
    const btn = dd.querySelector(".dd-btn"), list = dd.querySelector(".dd-list"), val = dd.querySelector(".dd-v");
    if (sel.id) { btn.id = sel.id + "-dd"; document.querySelectorAll(`label[for="${sel.id}"]`).forEach((l) => l.setAttribute("for", btn.id)); }
    const paint = () => { val.textContent = label(sel); };
    const build = () => {
      list.innerHTML = [...sel.options].map((o, i) =>
        `<button type="button" class="dd-opt ${i === sel.selectedIndex ? "sel" : ""}" role="option" data-i="${i}">${esc(o.textContent)}</button>`).join("");
      list.querySelectorAll(".dd-opt").forEach((b) => b.onclick = () => {
        sel.selectedIndex = +b.dataset.i;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        sel.dispatchEvent(new Event("input", { bubbles: true }));
        paint(); close(dd); btn.focus();
      });
    };
    btn.onclick = () => {
      if (dd.classList.contains("open")) return close(dd);
      close(openDd);
      build();
      const r = btn.getBoundingClientRect();
      dd.classList.toggle("up", window.innerHeight - r.bottom < 260 && r.top > 260);
      dd.classList.add("open"); openDd = dd;
      const s = list.querySelector(".sel"); if (s) s.scrollIntoView({ block: "nearest" });
    };
    btn.onkeydown = (e) => {
      const n = sel.options.length; if (!n) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        sel.selectedIndex = (sel.selectedIndex + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        paint(); if (dd.classList.contains("open")) build();
      } else if (e.key === "Escape") { close(dd); }
    };
    sel.addEventListener("change", paint);
    sel.addEventListener("dd-paint", paint);
    // الخيارات تتعبى أحياناً بعدين (مثل المجموعات في الإشعارات)
    new MutationObserver(paint).observe(sel, { childList: true, subtree: true, attributes: true });
    paint();
  }

  const scan = (root) => (root.querySelectorAll ? root.querySelectorAll("select.input") : []).forEach(enhance);
  scan(document);
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.matches && n.matches("select.input")) enhance(n); else scan(n); } })))
    .observe(document.body, { childList: true, subtree: true });
  // القيمة تتغيّر من الكود: نحدّث النص
  const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  Object.defineProperty(HTMLSelectElement.prototype, "value", {
    get() { return desc.get.call(this); },
    set(v) { desc.set.call(this, v); if (this.dataset.dd) this.dispatchEvent(new Event("dd-paint")); },
    configurable: true,
  });
  document.addEventListener("click", (e) => { if (openDd && !openDd.contains(e.target)) close(openDd); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openDd) close(openDd); }, true);
})();
