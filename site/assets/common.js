/* Shared behaviour: frosted nav, reveals, count-ups, smooth scroll, pill toggles, draggable stickers. */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.FW = { reduce };

  // frosted nav shrinks on scroll
  const nav = document.querySelector(".nav");
  const onScroll = () => nav && nav.classList.toggle("shrunk", scrollY > 60);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  // count-up numbers
  const fmt = (v, dec) => v.toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  function countUp(el) {
    const target = parseFloat(el.dataset.count), dec = +(el.dataset.dec || 0);
    const pre = el.dataset.prefix || "", suf = el.dataset.suffix || "";
    if (reduce) { el.textContent = pre + fmt(target, dec) + suf; return; }
    const t0 = performance.now(), dur = 1400;
    const step = (t) => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 4);
      el.textContent = pre + fmt(target * e, dec) + suf; if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // reveal on scroll (fade + rise + blur, clip-path wipes)
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    en.target.classList.add("in");
    en.target.querySelectorAll("[data-count]").forEach(countUp);
    if (en.target.matches("[data-count]")) countUp(en.target);
    en.target.dispatchEvent(new CustomEvent("reveal"));
    io.unobserve(en.target);
  }), { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
  window.FW.observe = (el) => io.observe(el);
  document.querySelectorAll(".reveal, [data-count]").forEach((el) => io.observe(el));

  // clip-path wipes: a fully clipped element never "intersects" in Chrome, so watch a proxy sentinel instead
  const wipeIO = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    const el = en.target._wipe; el.classList.add("in"); el.dispatchEvent(new CustomEvent("reveal"));
    wipeIO.unobserve(en.target); en.target.remove();
  }), { threshold: 0, rootMargin: "0px 0px -60px 0px" });
  document.querySelectorAll(".wipe").forEach((el) => {
    const s = document.createElement("span"); s.setAttribute("aria-hidden", "true");
    s.style.cssText = "position:absolute;inset:0;pointer-events:none;visibility:hidden";
    s._wipe = el; if (getComputedStyle(el.parentElement).position === "static") el.parentElement.style.position = "relative";
    const r = () => { s.style.top = el.offsetTop + "px"; s.style.left = el.offsetLeft + "px"; s.style.width = el.offsetWidth + "px"; s.style.height = el.offsetHeight + "px"; s.style.inset = "auto"; };
    el.parentElement.appendChild(s); r(); wipeIO.observe(s);
  });

  // pill toggle with sliding indicator
  window.FW.toggle = function (group, onChange) {
    const ind = group.querySelector(".ind");
    const place = () => { const b = group.querySelector('[aria-pressed="true"]'); if (!b || !ind) return;
      ind.style.width = b.offsetWidth + "px"; ind.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop - 4}px)`; };
    group.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || !group.contains(b)) return;
      group.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      place();
      const run = () => onChange && onChange(b);
      if (document.startViewTransition && !reduce && group.dataset.vt) document.startViewTransition(run); else run();
    });
    addEventListener("resize", place); requestAnimationFrame(place);
    if (document.fonts) document.fonts.ready.then(place);
    return place;
  };

  // draggable stickers
  document.querySelectorAll("[data-drag]").forEach((el) => {
    let sx, sy, ox = 0, oy = 0, drag = false;
    el.addEventListener("pointerdown", (e) => { drag = true; sx = e.clientX - ox; sy = e.clientY - oy; el.setPointerCapture(e.pointerId); el.style.animationPlayState = "paused"; });
    el.addEventListener("pointermove", (e) => { if (!drag) return; ox = e.clientX - sx; oy = e.clientY - sy; el.style.transform = `translate(${ox}px, ${oy}px)`; });
    el.addEventListener("pointerup", () => { drag = false; el.style.animationPlayState = ""; });
  });

  // lightweight smooth wheel scrolling (Lenis-style), desktop + fine pointer only
  if (!reduce && matchMedia("(pointer: fine)").matches) {
    let target = scrollY, current = scrollY, running = false;
    const max = () => document.documentElement.scrollHeight - innerHeight;
    const tick = () => { current += (target - current) * 0.12;
      if (Math.abs(target - current) < 0.5) { current = target; running = false; }
      scrollTo(0, current); if (running) requestAnimationFrame(tick); };
    addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.target.closest(".table-wrap, select")) return;
      e.preventDefault();
      if (!running) { target = current = scrollY; }
      target = Math.max(0, Math.min(max(), target + e.deltaY * (e.deltaMode === 1 ? 32 : 1)));
      if (!running) { running = true; requestAnimationFrame(tick); }
    }, { passive: false });
    addEventListener("scroll", () => { if (!running) target = current = scrollY; }, { passive: true });
    document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => {
      const el = document.querySelector(a.getAttribute("href")); if (!el) return;
      e.preventDefault(); target = Math.min(max(), el.getBoundingClientRect().top + scrollY - 70); current = scrollY;
      if (!running) { running = true; requestAnimationFrame(tick); }
      history.replaceState(null, "", a.getAttribute("href"));
    }));
  }
})();
