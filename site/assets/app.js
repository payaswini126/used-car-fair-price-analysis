/* FairWheels home: interactive hero field, dashboard charts and the listing explorer. */
(async () => {
  const { reduce } = window.FW;
  const COL = { Fair: "#BFF0D8", Overpriced: "#FF6B57", "Too cheap - inspect": "#FFD964" };
  const lakh = (v) => "₹" + (v / 1e5).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " L";
  const [summary, listing] = await Promise.all([
    fetch("/data/summary.json").then((r) => r.json()),
    fetch("/data/listings.json").then((r) => r.json()),
  ]);
  const C = Object.fromEntries(listing.columns.map((c, i) => [c, i]));
  const rows = listing.rows;
  document.getElementById("hud-n").textContent = rows.length.toLocaleString("en-IN");

  /* ---------------- hero: listings as a living particle field ---------------- */
  const cv = document.getElementById("field"), ctx = cv.getContext("2d");
  const hero = cv.parentElement, tip = document.getElementById("tip");
  const hx = document.getElementById("hud-x"), hy = document.getElementById("hud-y"), hm = document.getElementById("hud-mode");
  let W = 0, H = 0, dpr = 1, pts = [];
  const sample = rows.filter((_, i) => i % (matchMedia("(max-width: 640px)").matches ? 6 : 3) === 0);
  const lp = (p) => Math.log(p);
  const minL = lp(30000), maxL = lp(4e6);
  function layout() {
    dpr = Math.min(2, devicePixelRatio || 1); W = hero.clientWidth; H = hero.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const padL = W * 0.06, padR = W * 0.04, top = H * 0.16, bot = H * 0.12;
    pts = sample.map((r, i) => {
      const age = 2020 - r[C.year];
      const tx = padL + (age + Math.random() * 0.8) / 27 * (W - padL - padR);
      const ty = top + (1 - (Math.min(maxL, lp(r[C.selling_price])) - minL) / (maxL - minL)) * (H - top - bot);
      const a = Math.random() * Math.PI * 2, rad = Math.min(W, H) * (0.12 + Math.random() * 0.42);
      const sm = W < 640, cx = (sm ? W * 0.5 : W * 0.68) + Math.cos(a) * rad * (sm ? 1 : 1.2), cy = (sm ? H * 0.3 : H * 0.48) + Math.sin(a) * rad * (sm ? 0.55 : 0.8);
      const old = pts[i];
      return { r, tx, ty, cx, cy, x: old ? old.x : cx, y: old ? old.y : cy, vx: 0, vy: 0, a, s: 1.6 + Math.random() * 1.8 };
    });
  }
  layout(); addEventListener("resize", layout);
  let mx = -9999, my = -9999, down = false, t = 0, hoverPt = null;
  const local = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  cv.addEventListener("pointermove", (e) => { [mx, my] = local(e); hx.textContent = String(Math.round(mx)).padStart(3, "0"); hy.textContent = String(Math.round(my)).padStart(3, "0"); });
  cv.addEventListener("pointerleave", () => { mx = my = -9999; down = false; tip.classList.remove("on"); });
  cv.addEventListener("pointerdown", (e) => { [mx, my] = local(e); down = true; });
  addEventListener("pointerup", () => (down = false));
  function progress() { return Math.max(0, Math.min(1, scrollY / (H * 0.55))); }
  function frame() {
    t += 0.006; const p = reduce ? 1 : progress();
    hm.textContent = down ? "MAGNET" : p > 0.5 ? "SORTED BY AGE" : "CLOUD";
    ctx.clearRect(0, 0, W, H);
    // axes appear as the field sorts
    ctx.globalAlpha = p * 0.6; ctx.strokeStyle = "#3a3550"; ctx.fillStyle = "#8f8aa8"; ctx.font = "11px JetBrains Mono, monospace";
    for (let a = 0; a <= 25; a += 5) { const x = W * 0.06 + a / 27 * (W * 0.9); ctx.beginPath(); ctx.moveTo(x, H * 0.16); ctx.lineTo(x, H * 0.88); ctx.stroke(); ctx.fillText(a + " YRS", x + 4, H * 0.9); }
    ctx.globalAlpha = 1;
    let best = null, bestD = 6400;
    for (const q of pts) {
      const ox = q.cx + Math.cos(t + q.a) * 14, oy = q.cy + Math.sin(t * 1.3 + q.a) * 10;
      const gx = ox + (q.tx - ox) * p, gy = oy + (q.ty - oy) * p;
      q.vx += (gx - q.x) * 0.02; q.vy += (gy - q.y) * 0.02;
      const dx = q.x - mx, dy = q.y - my, d2 = dx * dx + dy * dy;
      if (d2 < 6400) { const f = (down ? -1.6 : 0.9) * (1 - d2 / 6400) * 2; const d = Math.sqrt(d2) || 1; q.vx += dx / d * f; q.vy += dy / d * f; }
      if (d2 < bestD) { bestD = d2; best = q; }
      q.vx *= 0.86; q.vy *= 0.86; q.x += q.vx; q.y += q.vy;
      if (reduce) { q.x = gx; q.y = gy; }
      ctx.fillStyle = COL[q.r[C.verdict]];
      ctx.globalAlpha = q.r[C.verdict] === "Fair" ? 0.55 : 0.95;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.s, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (best && !down) {
      ctx.strokeStyle = "#D7FF3D"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(best.x, best.y, 9, 0, 6.283); ctx.stroke();
      if (hoverPt !== best) {
        hoverPt = best; const r = best.r, g = r[C.gap_pct];
        tip.innerHTML = `<b>${r[C.name]}</b>${r[C.year]} · ${r[C.km_driven].toLocaleString("en-IN")} km · ${r[C.owner]}<br>Asks ${lakh(r[C.selling_price])} · fair ${lakh(r[C.fair_price])}<br><span class="tag" style="background:${COL[r[C.verdict]]}">${r[C.verdict]} ${g > 0 ? "+" : ""}${g}%</span>`;
      }
      tip.style.left = best.x + "px"; tip.style.top = best.y + "px"; tip.classList.add("on");
    } else if (!best) { tip.classList.remove("on"); hoverPt = null; }
    if (!reduce) requestAnimationFrame(frame);
  }
  if (reduce) { frame(); cv.addEventListener("pointermove", () => requestAnimationFrame(frame)); addEventListener("resize", () => requestAnimationFrame(frame)); } else requestAnimationFrame(frame);

  /* ---------------- depreciation curve with model pill toggle ---------------- */
  const curveEl = document.getElementById("curve"), curveToggle = document.getElementById("curve-toggle");
  const models = Object.keys(summary.curves).slice(0, 6);
  models.forEach((m, i) => { const b = document.createElement("button"); b.type = "button"; b.textContent = m.replace(/^(Maruti|Hyundai|Toyota|Mahindra) /, ""); b.dataset.m = m; b.setAttribute("aria-pressed", String(i === 0)); curveToggle.appendChild(b); });
  curveToggle.dataset.vt = "1";
  const NS = "http://www.w3.org/2000/svg";
  function drawCurve(model) {
    document.getElementById("curve-title").textContent = model;
    const d = summary.curves[model], w = 900, h = 300, L = 54, R = 20, T = 20, B = 36;
    const maxA = Math.max(10, Math.ceil(Math.max(...d.map((x) => x.age)) / 2) * 2), maxP = Math.ceil(Math.max(...d.map((x) => x.median_lakh)) * 1.15 / 2) * 2;
    const X = (a) => L + a / maxA * (w - L - R), Y = (p) => T + (1 - p / maxP) * (h - T - B);
    let s = `<g class="grid">`;
    for (let p = 0; p <= maxP; p += 2) s += `<line x1="${L}" x2="${w - R}" y1="${Y(p)}" y2="${Y(p)}"/><text x="${L - 10}" y="${Y(p) + 4}" text-anchor="end">₹${p}L</text>`;
    for (let a = 0; a <= maxA; a += 2) s += `<text x="${X(a)}" y="${h - 10}" text-anchor="middle">${a}y</text>`;
    s += `</g>`;
    const pts = d.filter((x) => x.age <= maxA);
    const path = pts.map((x, i) => `${i ? "L" : "M"}${X(x.age).toFixed(1)},${Y(x.median_lakh).toFixed(1)}`).join("");
    s += `<path class="line draw" d="${path}" stroke="#D7FF3D"/>`;
    pts.forEach((x) => { s += `<g><circle cx="${X(x.age)}" cy="${Y(x.median_lakh)}" r="7" fill="#121019" stroke="#FFB3DE" stroke-width="3"><title>${model}, ${x.age} yrs old: median ₹${x.median_lakh} lakh (${x.n} listings)</title></circle></g>`; });
    curveEl.innerHTML = s;
    const line = curveEl.querySelector(".draw"), len = line.getTotalLength();
    line.style.setProperty("--len", len);
    if (reduce) line.classList.add("in"); else requestAnimationFrame(() => requestAnimationFrame(() => line.classList.add("in")));
  }
  FW.toggle(curveToggle, (b) => drawCurve(b.dataset.m));
  document.getElementById("curve-card").addEventListener("reveal", () => drawCurve(curveToggle.querySelector('[aria-pressed="true"]').dataset.m));
  drawCurve(models[0]);

  /* ---------------- brand bars ---------------- */
  const brandBox = document.getElementById("brand-bars");
  const palette = ["#D7FF3D", "#B7A8FF", "#FF6B57", "#FFD964", "#7DB4FF", "#FFB3DE", "#BFF0D8"];
  function drawBrands(key) {
    const list = [...summary.brand_depreciation].sort((a, b) => key === "per_year_pct" ? b[key] - a[key] : b[key] - a[key]);
    const max = key === "per_year_pct" ? 20 : 100;
    brandBox.innerHTML = list.map((b, i) => `<div class="pbar"><span>${b.brand}</span><div class="rail"><div class="fill" data-w="${Math.abs(b[key]) / max * 100}" style="background:${palette[i % palette.length]}"></div></div><span class="val">${key === "per_year_pct" ? b[key].toFixed(1) + "%" : b[key].toFixed(0) + "%"}</span></div>`).join("");
    requestAnimationFrame(() => requestAnimationFrame(() => brandBox.querySelectorAll(".fill").forEach((f) => (f.style.width = f.dataset.w + "%"))));
  }
  FW.toggle(document.getElementById("brand-toggle"), (b) => drawBrands(b.dataset.k));
  brandBox.closest(".card").addEventListener("reveal", () => drawBrands("per_year_pct"));

  /* ---------------- seller stacks ---------------- */
  const sel = document.getElementById("seller-stacks");
  sel.innerHTML = summary.by_seller.map((s) => {
    const fair = 100 - s.overpriced_pct - s.too_cheap_pct;
    return `<div class="stack-row"><span>${s.seller_type}<br><span class="mono" style="font-size:11px;color:#8f8aa8">${s.listings.toLocaleString("en-IN")} listings</span></span>
      <div class="stack" role="img" aria-label="${s.seller_type}: ${s.too_cheap_pct}% too cheap, ${fair.toFixed(1)}% fair, ${s.overpriced_pct}% overpriced">
      <span style="flex-grow:${s.too_cheap_pct};background:var(--butter)"></span><span style="flex-grow:${fair};background:var(--mint)"></span><span style="flex-grow:${s.overpriced_pct};background:var(--coral)" title="${s.overpriced_pct}% overpriced"></span></div></div>`;
  }).join("") + `<p class="mono" style="font-size:11px;color:#8f8aa8">Overpriced: Individual ${summary.by_seller.find((s) => s.seller_type === "Individual").overpriced_pct}% · Dealer ${summary.by_seller.find((s) => s.seller_type === "Dealer").overpriced_pct}% · Trustmark dealers are only 27 listings</p>`;

  /* ---------------- model accuracy bars ---------------- */
  const g = summary.gb_perf, mb = document.getElementById("model-bars");
  const acc = [["R² (log price)", g.r2_log * 100, (g.r2_log).toFixed(3), "#D7FF3D"], ["Within ±10% of ask", g.within_10_pct, g.within_10_pct.toFixed(1) + "%", "#BFF0D8"],
    ["Median abs. error", g.median_ape_pct, g.median_ape_pct.toFixed(1) + "%", "#B7A8FF"], ["Mean abs. % error", g.mape_pct, g.mape_pct.toFixed(1) + "%", "#FFB3DE"]];
  mb.innerHTML = acc.map(([l, w, v, c]) => `<div class="pbar" style="grid-template-columns:170px 1fr 70px"><span>${l}</span><div class="rail"><div class="fill" data-w="${w}" style="background:${c}"></div></div><span class="val">${v}</span></div>`).join("");
  mb.closest(".card").addEventListener("reveal", () => mb.querySelectorAll(".fill").forEach((f) => (f.style.width = f.dataset.w + "%")));

  /* ---------------- explorer ---------------- */
  const st = { q: "", brand: "", fuel: "", trans: "", owner: "", age: 26, verdict: new Set(["Overpriced", "Fair", "Too cheap - inspect"]) };
  const bSel = document.getElementById("f-brand");
  [...new Set(rows.map((r) => r[C.brand]))].sort().forEach((b) => bSel.add(new Option(b, b)));
  const sc = document.getElementById("scatter"), sx = sc.getContext("2d");
  function filtered() {
    const q = st.q.toLowerCase();
    return rows.filter((r) => (!q || r[C.name].toLowerCase().includes(q)) && (!st.brand || r[C.brand] === st.brand) && (!st.fuel || r[C.fuel] === st.fuel)
      && (!st.trans || r[C.transmission] === st.trans) && (!st.owner || r[C.owner] === st.owner) && (2020 - r[C.year] <= st.age) && st.verdict.has(r[C.verdict]));
  }
  const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  function render() {
    const f = filtered();
    document.getElementById("k-n").textContent = f.length.toLocaleString("en-IN");
    document.getElementById("k-med").textContent = f.length ? lakh(median(f.map((r) => r[C.selling_price]))) : "–";
    document.getElementById("k-over").textContent = f.length ? (f.filter((r) => r[C.verdict] === "Overpriced").length / f.length * 100).toFixed(1) + "%" : "–";
    const mg = median(f.map((r) => r[C.gap_pct]));
    document.getElementById("k-gap").textContent = f.length ? (mg > 0 ? "+" : "") + mg.toFixed(1) + "%" : "–";
    // scatter
    const w = sc.clientWidth, h = sc.clientHeight, dp = Math.min(2, devicePixelRatio || 1);
    sc.width = w * dp; sc.height = h * dp; sx.setTransform(dp, 0, 0, dp, 0, 0); sx.clearRect(0, 0, w, h);
    const lo = Math.log(3e4), hi = Math.log(1e7), P = 30;
    const X = (v) => P + (Math.log(v) - lo) / (hi - lo) * (w - P * 2), Y = (v) => h - P - (Math.log(v) - lo) / (hi - lo) * (h - P * 2);
    sx.strokeStyle = "#15131F"; sx.setLineDash([6, 6]); sx.beginPath(); sx.moveTo(X(3e4), Y(3e4)); sx.lineTo(X(1e7), Y(1e7)); sx.stroke(); sx.setLineDash([]);
    sx.fillStyle = "#5d5a70"; sx.font = "11px JetBrains Mono, monospace"; sx.fillText("FAIR PRICE →", w - 110, h - 10); sx.save(); sx.translate(12, 110); sx.rotate(-Math.PI / 2); sx.fillText("ASKING →", 0, 0); sx.restore();
    const stroke = { Fair: "#1F7A6E", Overpriced: "#c43c2b", "Too cheap - inspect": "#a8851a" };
    f.forEach((r) => { sx.fillStyle = COL[r[C.verdict]]; sx.strokeStyle = stroke[r[C.verdict]]; sx.beginPath(); sx.arc(X(r[C.fair_price]), Y(r[C.selling_price]), 3.2, 0, 6.283); sx.fill(); sx.stroke(); });
    // table
    const top = [...f].sort((a, b) => b[C.gap_pct] - a[C.gap_pct]).slice(0, 60);
    document.getElementById("rows").innerHTML = top.map((r) => `<tr><td>${r[C.name]}</td><td>${r[C.year]}</td><td>${r[C.km_driven].toLocaleString("en-IN")}</td><td>${r[C.owner].replace(" Owner", "").replace(" & Above", "+")}</td><td>${lakh(r[C.selling_price])}</td><td>${lakh(r[C.fair_price])}</td><td>${r[C.gap_pct] > 0 ? "+" : ""}${r[C.gap_pct]}%</td><td><span class="v v-${r[C.verdict].split(" ")[0]}">${r[C.verdict].replace(" - inspect", "")}</span></td></tr>`).join("") || `<tr><td colspan="8">No listings match these filters.</td></tr>`;
    document.getElementById("t-note").textContent = `Showing top ${Math.min(60, f.length)} of ${f.length.toLocaleString("en-IN")} by gap above fair price`;
  }
  let raf = 0; const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };
  document.getElementById("f-q").addEventListener("input", (e) => { st.q = e.target.value; schedule(); });
  bSel.addEventListener("change", (e) => { st.brand = e.target.value; schedule(); });
  document.getElementById("f-owner").addEventListener("change", (e) => { st.owner = e.target.value; schedule(); });
  document.getElementById("f-age").addEventListener("input", (e) => { st.age = +e.target.value; document.getElementById("f-age-v").textContent = st.age; schedule(); });
  FW.toggle(document.getElementById("f-fuel"), (b) => { st.fuel = b.dataset.v; schedule(); });
  FW.toggle(document.getElementById("f-trans"), (b) => { st.trans = b.dataset.v; schedule(); });
  document.getElementById("f-verdict").addEventListener("click", (e) => { const b = e.target.closest(".chip"); if (!b) return;
    const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); on ? st.verdict.add(b.dataset.v) : st.verdict.delete(b.dataset.v); schedule(); });
  addEventListener("resize", schedule);
  render();
})();
