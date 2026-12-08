/* Fair-price checker: evaluates the exported ridge hedonic regression in the browser and lists real comparables. */
(async () => {
  const [m, listing] = await Promise.all([fetch("/data/checker.json").then((r) => r.json()), fetch("/data/listings.json").then((r) => r.json())]);
  const C = Object.fromEntries(listing.columns.map((c, i) => [c, i]));
  const $ = (id) => document.getElementById(id);
  const lakh = (v) => "₹" + (v / 1e5).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " lakh";
  const sel = $("c-model");
  m.models.forEach((x) => sel.add(new Option(x, x)));
  sel.value = m.models.includes("Maruti Swift") ? "Maruti Swift" : m.models[0];
  const coef = (group, level) => (m.cat[group] && m.cat[group][level]) || 0;

  function estimate(v) {
    const z = m.intercept + coef("model_grp", v.model) + coef("fuel", v.fuel) + coef("transmission", v.trans) + coef("seller_type", v.seller)
      + coef("owner", v.owner) + m.age * (2020 - v.year) + m.log_km * Math.log(Math.max(1000, v.km));
    return Math.exp(z);
  }
  function update() {
    const v = { model: sel.value, year: +$("c-year").value || 2015, km: +$("c-km").value || 60000, fuel: $("c-fuel").value, trans: $("c-trans").value,
      owner: $("c-owner").value, seller: $("c-seller").value, ask: +$("c-ask").value || 0 };
    v.year = Math.max(1994, Math.min(2020, v.year));
    const fair = estimate(v), band = m.mape_pct / 100;
    $("o-fair").textContent = lakh(Math.round(fair / 1000) * 1000);
    $("o-range").textContent = `Typical range ${lakh(fair * (1 - band))} to ${lakh(fair * (1 + band))} (±${m.mape_pct}% model error)`;
    if (v.ask) {
      const gap = (v.ask - fair) / fair * 100;
      const verdict = gap > 20 ? "Overpriced 🚩" : gap < -20 ? "Too cheap, inspect carefully 🔍" : "Fair price ✅";
      $("o-verdict").textContent = `${verdict} (${gap > 0 ? "+" : ""}${gap.toFixed(1)}%)`;
      $("o-why").textContent = gap > 20 ? `Ask is ${lakh(v.ask - fair)} above the estimate. Use comparables below to negotiate.`
        : gap < -20 ? "Much cheaper than similar cars. Check for accident history, flood damage, a pending loan or missing papers." : "Within 20% of what similar cars ask.";
      $("o-pin").style.left = Math.max(2, Math.min(98, 50 + gap / 20 * 16.5)) + "%";
    } else { $("o-verdict").textContent = "Add an asking price to get a verdict"; $("o-why").textContent = ""; $("o-pin").style.left = "50%"; }
    // comparables
    const other = v.model.endsWith("(other)"), brand = v.model.replace(" (other)", "");
    const comps = listing.rows.filter((r) => (other ? r[C.brand] === brand : r[C.model] === v.model) && Math.abs(r[C.year] - v.year) <= 1)
      .map((r) => [r, (r[C.fuel] !== v.fuel) * 4e5 + (r[C.transmission] !== v.trans) * 2e5 + Math.abs(r[C.km_driven] - v.km)])
      .sort((a, b) => a[1] - b[1]).slice(0, 10).map((x) => x[0]);
    const med = comps.length ? [...comps.map((r) => r[C.selling_price])].sort((a, b) => a - b)[comps.length >> 1] : 0;
    $("comp-title").textContent = comps.length ? `${comps.length} closest (same fuel and gearbox first, then km) · median ask ${lakh(med)}` : "No close listings in the data for this model and year";
    $("comp").innerHTML = comps.map((r) => `<tr><td>${r[C.name]}</td><td>${r[C.year]}</td><td>${r[C.km_driven].toLocaleString("en-IN")}</td><td>${r[C.owner].replace(" Owner", "")}</td><td>${r[C.fuel]}</td><td>${lakh(r[C.selling_price])}</td><td><span class="v v-${r[C.verdict].split(" ")[0]}">${r[C.verdict].replace(" - inspect", "")}</span></td></tr>`).join("");
  }
  $("form").addEventListener("input", update);
  $("form").addEventListener("change", update);
  update();
})();
