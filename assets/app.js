/* PCC Analytics: the page. All numbers come from engine.js. */
(function () {
  const M = window.PCC_METRICS, K = M.kpis, L = window.PCCLoader, F = M.fields;
  let E, LAST;                                                  // rebuilt every time the data changes
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const S = { g: "W", scope: {}, tab: "overview", kpi: null, picked: false, all: false, open: new Set(), sort: "score", pair: "ask|review" };
  const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const DAYS_KPI = new Set(["audit", "cash", "attendance"]);       // counted in days, so volume is small by nature
  const f1 = (v) => (v === null || v === undefined ? "–" : v.toFixed(1) + "%"), f0 = (v) => Math.round(v).toLocaleString("en-IN");
  const signed = (v, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ICON = { good: "●", mid: "▲", bad: "■" }, WORD = { good: "On target", mid: "Close", bad: "Behind" };
  const icon = (st) => (st ? `<span class="g" aria-hidden="true">${ICON[st]}</span>` : "");
  const chip = (st, text) => (st ? `<span class="st ${st}">${icon(st)}${text || WORD[st]}</span>` : '<span class="muted small">No target</span>');
  const day = (d) => +d.slice(8) + " " + MON[+d.slice(5, 7) - 1];
  const name = (b, g = S.g) => (g === "D" ? day(b) : g === "M" ? MON[+b.slice(5, 7) - 1] : "wk " + day(b));
  const buckets = (n = 8) => E.keys[S.g].slice(-n).reverse();
  const nowWord = () => ({ D: "Today", W: "This week", M: "This month" }[S.g]), unit = () => ({ D: "day", W: "week", M: "month" }[S.g]);
  const scopeName = (s = S.scope) => (s.pcc ? `${s.pcc}, ${s.clinic}` : s.clinic || s.city || "All cities");
  const T = (b, s = S.scope) => E.totals(S.g, b, s);
  const setScope = (s) => { S.scope = s; S.open.clear(); draw(); };

  /* ---------- drawing helpers ---------- */
  const line = (pts) => pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
  function spark(values) {
    const v = values.filter((x) => x !== null); if (v.length < 2) return "<svg></svg>";
    const lo = Math.min(...v), hi = Math.max(...v), y = (x) => 20 - (16 * (x - lo)) / (hi - lo || 1);
    const pts = values.map((x, i) => (x === null ? null : [2 + (i * 112) / (values.length - 1), y(x)])).filter(Boolean), e = pts.at(-1);
    return `<svg viewBox="0 0 118 24" preserveAspectRatio="none" aria-hidden="true"><path d="${line(pts)}" fill="none" stroke="var(--mute)" stroke-width="1.5" vector-effect="non-scaling-stroke"/><path d="M${e[0]} ${e[1]}h.01" stroke="var(--ink)" stroke-width="6" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const ticks = (lo, hi, n = 4) => { const raw = (hi - lo) / n, st = [1, 2, 5, 10, 20, 25].find((s) => s >= raw) || 50, o = []; for (let t = Math.ceil(lo / st) * st; t <= hi + 1e-9; t += st) o.push(t); return o; };

  function controlChart(box, k, scope) {
    const d = K[k], c = E.control(k, S.g, scope, { D: 42, W: 26, M: 8 }[S.g]), P = c.points;
    if (P.length < 3) { box.innerHTML = '<p class="muted">Not enough activity to chart.</p>'; return ""; }
    const W = Math.max(300, box.clientWidth), H = 270, L = 40, R = 14, TP = 14, B = 26;
    const all = P.flatMap((p) => [p.value, p.low, p.high]).concat(d.target), lo = Math.max(0, Math.min(...all) - 3), hi = Math.min(100, Math.max(...all) + 3);
    const x = (i) => L + ((W - L - R) * i) / (P.length - 1), y = (v) => TP + ((H - TP - B) * (hi - v)) / (hi - lo);
    const band = line(P.map((p, i) => [x(i), y(p.high)])) + line(P.map((p, i) => [x(i), y(p.low)]).reverse()).replace("M", "L") + "Z";
    const every = Math.ceil(P.length / Math.max(3, Math.floor((W - L) / 74))), tY = y(d.target), cY = y(c.centre);
    box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${d.label} by ${unit()}, with its normal range and target">
      ${ticks(lo, hi).map((t) => `<path d="M${L} ${y(t)}H${W - R}" stroke="var(--line)"/><text x="${L - 7}" y="${y(t) + 4}" text-anchor="end">${t}%</text>`).join("")}
      <path d="${band}" fill="var(--band)"/><path d="M${L} ${cY}H${W - R}" stroke="var(--mute)" stroke-dasharray="4 4"/><path d="M${L} ${tY}H${W - R}" stroke="var(--ink)" stroke-width="1.5"/>
      <path d="${line(P.map((p, i) => [x(i), y(p.value)]))}" fill="none" stroke="var(--s1)" stroke-width="2" stroke-linejoin="round"/>
      ${P.map((p, i) => (p.signal ? `<circle cx="${x(i)}" cy="${y(p.value)}" r="6" fill="${p.signal === "below" ? "#dc3c3d" : "#0aac23"}" stroke="var(--panel)" stroke-width="2"/>` : i === P.length - 1 ? `<circle cx="${x(i)}" cy="${y(p.value)}" r="5" fill="var(--s1)" stroke="var(--panel)" stroke-width="2"/>` : "")).join("")}
      ${P.map((p, i) => ((P.length - 1 - i) % every ? "" : `<text x="${x(i)}" y="${H - 7}" text-anchor="${i === P.length - 1 ? "end" : i ? "middle" : "start"}">${S.g === "M" ? name(p.bucket) : day(p.bucket)}</text>`)).join("")}
      ${P.map((p, i) => `<rect x="${x(i) - (W - L - R) / P.length / 2}" y="0" width="${(W - L - R) / P.length}" height="${H - B}" fill="transparent" data-tip="${name(p.bucket)}\n${p.num} of ${p.den} = ${f1(p.value)}\nNormal range ${p.low.toFixed(0)}–${p.high.toFixed(0)}%${p.signal ? "\n" + (p.signal === "below" ? "Below" : "Above") + " the normal range" : ""}"/>`).join("")}</svg>`;
    $("#ccUsual").textContent = `Usual level ${c.centre.toFixed(1)}%`;
    const r = P.filter((p) => p.recent && p.signal), lows = r.filter((p) => p.signal === "below").length;
    return lows ? `${lows} recent ${unit()}${lows > 1 ? "s" : ""} fell below the normal range. That is unlikely to be chance, so look for a cause.` : r.length ? "Recent results are above the normal range. That is unlikely to be chance, so find out what worked." : P.at(-1).value < d.target ? "The latest result is under target but within the normal range. It is the usual level, so the process needs to change, not one day." : "Results are on target and within the normal range.";
  }

  function changeChart(box, D) {
    const rows = D.parts.filter((p) => p.now !== null || p.before !== null), W = Math.max(280, box.clientWidth), rh = 32, L = Math.min(118, W * .3), R = 52, H = rows.length * rh + 6;
    const ext = Math.max(.5, ...rows.flatMap((p) => [Math.max(0, p.performance) + Math.max(0, p.mix), -Math.min(0, p.performance) - Math.min(0, p.mix)]));
    const mid = L + (W - L - R) / 2, sc = (W - L - R) / 2 / ext;
    const bar = (v, from, col, yy) => (Math.abs(v) * sc < .5 ? "" : `<rect x="${v > 0 ? mid + from * sc + 1 : mid - from * sc + v * sc - 1}" y="${yy}" width="${Math.max(1, Math.abs(v) * sc)}" height="16" rx="2" fill="${col}"/>`);
    box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Contribution to the change, in points"><path d="M${mid} 0V${H}" stroke="var(--mute)"/>
      ${rows.map((p, i) => { const yy = i * rh + 8, same = p.performance * p.mix > 0; return `<text class="k" x="0" y="${yy + 13}">${p.name}</text>${bar(p.performance, 0, "var(--s1)", yy)}${bar(p.mix, same ? Math.abs(p.performance) : 0, "var(--s2)", yy)}<text class="k" x="${W}" y="${yy + 13}" text-anchor="end">${signed(p.total)}</text><rect x="0" y="${yy - 6}" width="${W}" height="${rh}" fill="transparent" data-tip="${p.name}: ${f1(p.before)} to ${f1(p.now)}\nPerformance ${signed(p.performance, 2)} pts\nVolume mix ${signed(p.mix, 2)} pts"/>`; }).join("")}</svg>`;
  }

  function scatter(box) {
    const [a, b] = S.pair.split("|"), bk = buckets(1)[0];
    const pts = E.people(S.scope.pcc ? { clinic: S.scope.clinic } : S.scope).map((p) => { const t = T(bk, p.scope); return { ...p, x: E.rate(t, a), y: E.rate(t, b), red: E.clearlyRed(t, a) || E.clearlyRed(t, b) }; }).filter((p) => p.x !== null && p.y !== null);
    if (!pts.length) { box.innerHTML = '<p class="muted">No activity in this period.</p>'; return; }
    const W = Math.max(300, box.clientWidth), H = 340, L = 44, R = 16, TP = 12, B = 42;
    const rng = (v, t) => { const lo = Math.min(...v, t), hi = Math.max(...v, t), pad = Math.max(2, (hi - lo) * .1); return [Math.max(0, lo - pad), Math.min(102, hi + pad)]; };
    const X = rng(pts.map((p) => p.x), K[a].target), Y = rng(pts.map((p) => p.y), K[b].target);
    const x = (v) => L + ((W - L - R) * (v - X[0])) / (X[1] - X[0]), y = (v) => TP + ((H - TP - B) * (Y[1] - v)) / (Y[1] - Y[0]), used = [];
    const label = (p) => { const w = p.name.length * 7 + 4, right = x(p.x) + 12 + w < W; let ly = y(p.y) + 4; const lx = right ? x(p.x) + 10 : x(p.x) - 10 - w; if (used.some((u) => Math.abs(u[1] - ly) < 14 && Math.abs(u[0] - lx) < w)) return ""; used.push([lx, ly]); return `<text class="k" x="${right ? lx : x(p.x) - 10}" y="${ly}" text-anchor="${right ? "start" : "end"}">${p.name}</text>`; };
    box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${K[a].label} against ${K[b].label} for each PCC">
      ${ticks(...X).map((t) => `<path d="M${x(t)} ${TP}V${H - B}" stroke="var(--line)"/><text x="${x(t)}" y="${H - B + 17}" text-anchor="middle">${t}%</text>`).join("")}${ticks(...Y).map((t) => `<path d="M${L} ${y(t)}H${W - R}" stroke="var(--line)"/><text x="${L - 7}" y="${y(t) + 4}" text-anchor="end">${t}%</text>`).join("")}
      <path d="M${x(K[a].target)} ${TP}V${H - B}M${L} ${y(K[b].target)}H${W - R}" stroke="var(--ink)" stroke-width="1.5"/>
      <text class="k" x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">${K[a].label}</text>
      ${pts.map((p) => `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="${S.scope.pcc === p.name ? 8 : 5.5}" fill="${p.red ? "#dc3c3d" : "var(--s1)"}" stroke="var(--panel)" stroke-width="2"/>`).join("")}${pts.filter((p) => p.red || S.scope.pcc === p.name || pts.length < 9).map(label).join("")}
      ${pts.map((p) => `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="13" fill="transparent" data-tip="${p.name}, ${p.clinic}\n${K[a].label} ${f1(p.x)}\n${K[b].label} ${f1(p.y)}"/>`).join("")}</svg>`;
  }

  /* ---------- overview ---------- */
  function actions(bk, spot) {
    const ks = Object.keys(K).filter((k) => K[k].weight), sh = ks.flatMap((k) => E.shared(k, S.g, bk, S.scope));
    const covered = (p, k) => sh.some((s) => s.k === k && (s.level === "city" ? s.name === p.city : s.name === p.clinic));
    const say = { sla: "Every clinic is late, so check the courier or lab first", b2d: "Everyone is affected, so check doctor hours and slot changes at the clinic first" };
    const size = (s) => (1 - s.value / K[s.k].target) * K[s.k].weight * (s.level === "city" ? 1.5 : 1);      // how far behind, times how much it matters
    const items = [...new Set(sh.map((s) => s.name))].map((who) => {
      const own = sh.filter((s) => s.name === who).sort((a, b) => size(b) - size(a)), s = own[0];
      return { scope: s.scope, who, sub: `${s.level === "city" ? "All " : ""}${s.n} ${s.level === "city" ? "clinics" : "PCCs"}, shared cause`, level: "bad", top: s, finding: own.map((o) => `${K[o.k].label} is ${f1(o.value)} against ${K[o.k].target}%`).join(". "),
        action: say[s.k] || `Everyone is behind, so fix the process: ${K[s.k].action[0].toLowerCase() + K[s.k].action.slice(1)}`, w: 10 + own.reduce((a, o) => a + size(o), 0) + (s.level === "city" ? 5 : 0) + (spot && spot.clinic === who ? 3 : 0) };                       // a fresh drop outranks a long-standing gap
    });
    for (const p of E.people(S.scope)) {
      const ds = E.diagnose(T(bk, p.scope)).filter((d) => !covered(p, d.k));
      if (ds.length) items.push({ scope: p.scope, who: p.name, sub: p.clinic, level: ds[0].level, finding: ds.map((d) => `${d.finding} (${d.evidence.toLowerCase()})`).join(". "), action: ds[0].action, k: K[ds[0].k] ? ds[0].k : "d2p",
        w: ds.some((d) => d.level === "bad") ? 1 + ds.filter((d) => K[d.k]).reduce((a, d) => a + (1 - E.rate(T(bk, p.scope), d.k) / K[d.k].target) * K[d.k].weight, 0) / 10 : .5 });
    }
    // Only the three biggest are "Act now". If everything is urgent, nothing is.
    return items.sort((a, b) => b.w - a.w).map((x, i) => ({ ...x, k: x.k || x.top.k, tier: x.level !== "bad" ? ["mid", "Watch"] : i < 3 ? ["bad", "Act now"] : ["mid", "Next"] }));
  }

  /** The clearest recent drop: a clinic KPI whose latest periods sit below its own normal range. This is what the page opens on. */
  function spotlight() {
    let best = null;
    for (const clinic of [...new Set(E.people(S.scope).map((p) => p.clinic))]) for (const k of Object.keys(K)) {
      if (!K[k].weight || DAYS_KPI.has(k)) continue;
      const city = E.roster.find((r) => r.clinic === clinic).city, scope = { city, clinic }, c = E.control(k, S.g, scope, { D: 42, W: 26, M: 8 }[S.g]), P = c.points;
      let n = 0; while (n < P.length && P.at(-1 - n).signal === "below" && P.at(-1 - n).recent) n++;
      const drop = n ? c.centre - P.at(-1).value : 0, size = n * drop * K[k].weight; if (n && (!best || size > best.size)) best = { k, scope, clinic, n, now: P.at(-1).value, usual: c.centre, size };
    }
    return best;
  }

  function overview(main) {
    const [b0, b1] = buckets(2), t = T(b0), prev = T(b1), hist = buckets(8).reverse(), opp = E.opportunity(t).filter((o) => o.value !== null);
    const on = opp.filter((o) => o.status === "good").length, worst = [...opp].filter((o) => o.status !== "good").sort((a, b) => a.value / a.target - b.value / b.target)[0], spot = S.scope.pcc ? null : spotlight(), acts = actions(b0, spot), sc = E.score(t);
    const auto = !S.kpi && spot, fk = S.kpi || (spot ? spot.k : "b2d"), fs = auto ? spot.scope : S.scope, shown = S.all ? acts : acts.slice(0, 5);
    const top = acts[0]?.top;
    const headline = top && top.name !== scopeName() ? `Look at ${top.name} first: ${K[top.k].label.toLowerCase()} is ${f1(top.value)} there` : worst ? `${K[worst.k].label} is furthest behind, at ${f1(worst.value)} against ${worst.target}%` : "Nothing needs attention";
    const partial = S.g === "D" ? day(b0) : S.g === "W" ? `${day(b0)} to ${day(LAST)}` : `1 to ${day(LAST)}`;
    const D = E.decompose(fk, S.g, b0, b1, fs), d = K[fk], title = auto ? `${spot.clinic}, ${d.label.toLowerCase()}` : d.label, eff = E.reminderEffect(E.totals("M", E.keys.M.at(-1), S.scope));
    main.innerHTML = `<div class="lead"><h2>${opp.length ? `${scopeName()}: ${on} of ${opp.length} KPIs are on target. ${headline}` : `${scopeName()}: no activity, likely a weekly off or leave`}</h2>
      <p>${nowWord()}, ${partial}, compared with the ${unit()} before. ${sc.total === null ? "" : `Score ${sc.total.toFixed(0)} out of 100.`} Pick a KPI to see its trend and what moved it.</p></div>
      ${spot ? `<div class="spot"><p><b>Clearest drop: ${spot.clinic}.</b> ${K[spot.k].label} is ${f1(spot.now)} against its usual ${f1(spot.usual)}, and has been below its normal range for ${spot.n === 1 ? `1 ${unit()}` : `${spot.n} ${unit()}s in a row`}.</p>${auto ? "" : '<button class="btn" id="spotGo">Show the chart</button>'}</div>` : ""}
      <div class="key"><span class="st good">${icon("good")}On target</span><span class="st mid">${icon("mid")}Close: at least 90% of target</span><span class="st bad">${icon("bad")}Behind: under 90% of target</span></div>
      <div class="tiles">${Object.entries(K).map(([k, m]) => { const v = E.rate(t, k), p = E.rate(prev, k), st = E.status(v, m.target), ch = v === null || p === null ? null : v - p;
        return `<button class="tile" data-k="${k}" aria-pressed="${!auto && k === fk}"><span class="n">${m.label}</span><span class="v">${f1(v)}${st ? `<span class="st ${st}" title="${WORD[st]}">${icon(st)}<span class="small">${{ good: "On", mid: "Close", bad: "Behind" }[st]}</span></span>` : ""}</span><span class="d">Target ${m.target}%${ch === null ? "" : `, ${signed(ch)} pts`}</span>${spark(hist.map((b) => E.rate(T(b), k)))}</button>`; }).join("")}</div>
      <div class="grid">
       <section class="card w7"><h2>${title}: is this a real change?</h2><p class="muted" id="ccNote"></p><div id="cc"></div><div class="lg"><span><i class="ln" style="background:var(--s1)"></i>${d.label}</span><span><i class="ln" style="background:var(--ink)"></i>Target ${d.target}%</span><span><i class="ln dash"></i><span id="ccUsual"></span></span><span><i style="background:var(--band)"></i>Normal range for the volume</span><span><i style="background:#dc3c3d;width:10px;border-radius:50%"></i>Below the range</span><span><i style="background:#0aac23;width:10px;border-radius:50%"></i>Above it</span></div></section>
       <section class="card w5"><h2>${title}: what moved it?</h2>${D && D.parts.length ? `<p class="muted">${f1(D.before)} to ${f1(D.now)}, ${signed(D.change)} points. Each bar is that ${D.parts[0].level === "pcc" ? "PCC" : D.parts[0].level}'s share of the change.</p><div id="ch"></div><div class="lg"><span><i style="background:var(--s1)"></i>Performance: the rate itself changed</span><span><i style="background:var(--s2)"></i>Mix: more or fewer patients there</span></div>` : `<p class="muted">${S.scope.pcc ? "This view is one person. Pick their clinic or city to compare who moved the number." : "No activity to compare in one of the two periods."}</p>`}
       ${eff.reached === null || eff.missed === null ? "" : `<h3 style="margin-top:16px">Reminder calls and show-up</h3><p class="muted small">This month, ${f1(eff.reached)} of patients who answered the reminder came, against ${f1(eff.missed)} of those who did not. Some of that gap may be because people who answer are keener to come anyway.</p>`}</section>
       <section class="card w7"><h2>Where to act first</h2><p class="muted">Shared causes come first. A person is listed only when the gap is bigger than chance would explain. The three biggest are marked Act now.</p>${acts.length ? `<ul class="act">${shown.map((a, i) => `<li><div class="who"><button class="lk" data-a="${i}">${a.who}</button><span>${a.sub}</span></div><div>${chip(...a.tier)} ${a.finding}<div class="muted small">${a.action}</div></div></li>`).join("")}</ul>${acts.length > 5 ? `<p><button class="lk" id="moreActs">${S.all ? "Show the first 5" : `Show all ${acts.length}`}</button></p>` : ""}` : "<p>Nothing is clearly behind in this view.</p>"}</section>
       <section class="card w5"><h2>What reaching each target is worth</h2><p class="muted">Bars show progress to target, which is the line on the right.</p>${[...opp].sort((a, b) => a.value / a.target - b.value / b.target).map((o) => `<div class="gap"><span>${K[o.k].short}</span><span class="bar" data-tip="${K[o.k].label}\n${f1(o.value)} against ${o.target}%"><i class="${o.status}" style="width:${Math.min(100, (100 * o.value) / o.target)}%"></i></span><span class="r">${o.status === "good" ? "On target" : `<b>${f0(Math.ceil(o.missed - 1e-9))}</b> more ${K[o.k].unit}`}</span></div>`).join("")}
</section></div>`;
    $("#ccNote").textContent = controlChart($("#cc"), fk, fs); if ($("#ch")) changeChart($("#ch"), D);
    $$(".tile").forEach((b) => (b.onclick = () => { S.kpi = b.dataset.k; const y = scrollY; draw(); scrollTo(0, y); $(`.tile[data-k=${S.kpi}]`).focus({ preventScroll: true }); }));
    $$("[data-a]").forEach((b) => (b.onclick = () => { const a = acts[b.dataset.a]; S.kpi = a.k; setScope(a.scope); scrollTo(0, 0); }));
    if ($("#spotGo")) $("#spotGo").onclick = () => { S.kpi = null; draw(); $("#cc").scrollIntoView({ block: "center" }); };
    if ($("#moreActs")) $("#moreActs").onclick = () => { S.all = !S.all; const y = scrollY; draw(); scrollTo(0, y); $("#moreActs").focus({ preventScroll: true }); };
  }

  /* ---------- line items ---------- */
  const rowsOf = (s) => (s.rate ? [{ rate: s.rate, label: K[s.rate].label, field: K[s.rate].num, of: K[s.rate].den, target: K[s.rate].target, indent: 0, meaning: "The rate for this section." }] : []).concat(s.rows);
  function lines(main) {
    const bs = buckets(8), tot = new Map(), get = (sc, b) => { const k = JSON.stringify(sc) + b; if (!tot.has(k)) tot.set(k, T(b, sc)); return tot.get(k); };
    const row = (s, r, i, sc, depth, label) => {
      const id = `${s.key}.${i}|${sc.city || ""}|${sc.clinic || ""}|${sc.pcc || ""}`, kids = E.children(sc), open = S.open.has(id), t = get(sc, bs[0]);
      const p = r.of ? E.pct(t[r.field], t[r.of]) : null, st = E.status(p, r.target);
      const past = bs.slice(1).map((b) => { const x = get(sc, b); if (!r.rate) return `<td class="muted">${f0(x[r.field])}</td>`; const q = E.pct(x[r.field], x[r.of]), z = E.status(q, r.target); return `<td class="${z}">${z && z !== "good" ? icon(z) : ""}${f1(q)}</td>`; }).join("");
      const text = depth ? label : esc(r.label);
      return `<tr class="${r.rate ? "rate" : ""} ${depth ? "kid" : ""}"><th scope="row" class="i${Math.min(3, r.indent + depth)} ${r.leak && !depth ? "leak" : ""}">${kids.length ? `<button class="tog" aria-expanded="${open}" data-o="${esc(id)}">${text}</button>` : `<span class="nt">${text}</span>`}${depth ? "" : `<button class="info" aria-label="What ${text} means" data-tip="${esc(r.meaning + (r.of ? "\nMeasured out of: " + fieldName(r.of) : "") + (r.target === null || r.target === undefined ? "" : "\nTarget: " + r.target + "%"))}">i</button>`}</th>
        <td>${f0(t[r.field])}</td><td class="muted">${r.of ? f0(t[r.of]) : "–"}</td><td class="${st}">${icon(st)}${r.of ? f1(p) : "–"}</td><td class="muted">${r.target === null || r.target === undefined ? "–" : r.target + "%"}</td>${past}</tr>` + (open ? kids.map((c) => row(s, r, i, c.scope, depth + 1, c.name)).join("") : "");
    };
    let group = "";
    main.innerHTML = `<div class="lead"><h2>${scopeName()}: every line item</h2><p>Bold rows say whether there is a problem. The rows under them say why. Open any row with the arrow to go from city to clinic to PCC.</p></div><div class="key"><span class="st good">${icon("good")}Meets target</span><span class="st mid">${icon("mid")}Within 10%</span><span class="st bad">${icon("bad")}Behind</span><span>A 0% target is green only at 0. Red labels mark patients or money being lost.</span></div>` +
      M.sections.map((s) => `${s.group !== group ? `<h2 class="grp">${(group = s.group)}</h2>` : ""}<section class="sec"><h3>${s.title}</h3><div class="scroll"><table class="li"><thead><tr><th>Line item</th><th>${nowWord()}</th><th>Out of</th><th>%</th><th>Target</th>${bs.slice(1).map((b) => `<th>${name(b)}</th>`).join("")}</tr></thead><tbody>${rowsOf(s).map((r, i) => row(s, r, i, S.scope, 0)).join("")}</tbody></table></div></section>`).join("");
    $$("[data-o]").forEach((b) => (b.onclick = () => { const id = b.dataset.o; S.open.has(id) ? S.open.delete(id) : S.open.add(id); const y = scrollY, x = b.closest(".scroll").scrollLeft; draw(); scrollTo(0, y); const n = $$("[data-o]").find((q) => q.dataset.o === id); n.closest(".scroll").scrollLeft = x; n.focus({ preventScroll: true }); }));
  }
  const NAMES = {}; M.sections.forEach((s) => s.rows.forEach((r) => (NAMES[r.field] ??= r.label.toLowerCase())));
  const fieldName = (f) => ({ att_expected: "working days less planned leave" }[f] || NAMES[f] || f);

  /* ---------- compare ---------- */
  const PAIRS = { "ask|review": "Asked and reviews given", "d2p|e2b": "Purchases and follow-ups", "connect|b2d": "Reminder reach and visits", "tasks|sla": "Tasks and orders on time" };
  function compare(main) {
    const b = buckets(1)[0], b1 = buckets(2)[1], ks = Object.keys(K).filter((k) => K[k].weight), sc0 = S.scope.pcc ? { city: S.scope.city, clinic: S.scope.clinic } : S.scope;
    const rows = E.people(sc0).map((p) => { const t = T(b, p.scope), s = E.score(t), q = E.score(T(b1, p.scope)); return { ...p, t, s, ch: s.total === null || q.total === null ? null : s.total - q.total }; });
    const val = (r) => (S.sort === "score" ? r.s.total : E.rate(r.t, S.sort)); rows.sort((x, y) => (val(y) ?? -1) - (val(x) ?? -1));
    const best = rows.filter((r) => r.s.total !== null).sort((x, y) => y.s.total - x.s.total), low = best.at(-1);
    main.innerHTML = `<div class="lead"><h2>${best.length > 1 ? `${best[0].name} leads with ${best[0].s.total.toFixed(0)} out of 100. ${low.name} is lowest with ${low.s.total.toFixed(0)}` : "PCC scores"}</h2><p>${nowWord()}, ${scopeName(sc0)}. ${S.g === "M" ? "Use the monthly score for reviews and incentives." : "Scores over a day or week move a lot by chance. Use Month before judging a person."}</p></div>
      <div class="grid"><section class="card w12"><h2>PCC scorecard</h2><p class="muted">Pick a column heading to sort. Faded cells rest on fewer than ${M.low_volume_below} patients or orders.</p><div class="scroll"><table class="heat"><thead><tr><th>PCC</th>${["score", ...ks].map((k) => `<th><button class="sort" data-s="${k}" aria-pressed="${S.sort === k}">${k === "score" ? "Score" : K[k].short}</button></th>`).join("")}<th>Change</th><th>Control flags</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><th scope="row"><button class="lk" data-p="${r.name}">${r.name}</button><span>${r.clinic}</span></th><td><span class="cell ${r.s.status || "none"}"><b>${r.s.total === null ? "–" : r.s.total.toFixed(0)}</b></span></td>${ks.map((k) => { const v = E.rate(r.t, k), st = E.status(v, K[k].target), n = r.t[K[k].den], lowN = n < M.low_volume_below && !DAYS_KPI.has(k); return `<td><span class="cell ${v === null ? "none" : st} ${lowN && v !== null ? "low" : ""}" data-tip="${r.name}: ${K[k].label}\n${r.t[K[k].num]} of ${n}${v === null ? "" : " = " + f1(v)}\nTarget ${K[k].target}%\n${(r.s.points[k] ?? 0).toFixed(1)} of ${K[k].weight} points">${v === null ? "–" : (st !== "good" ? icon(st) : "") + v.toFixed(st !== "good" && Math.round(v) >= K[k].target ? 1 : 0) + "%"}</span></td>`; }).join("")}<td><span class="cell">${r.ch === null ? "–" : signed(Math.round(r.ch), 0)}</span></td><td style="text-align:left;padding-left:8px;font-size:13px">${r.s.flags.map((f) => `<span class="st bad">${icon("bad")}${f}</span>`).join(" ")}</td></tr>`).join("")}</tbody></table></div></section>
      <section class="card w7"><div class="hd"><h2>Behaviour or process?</h2><select id="pair" aria-label="KPIs to compare" style="max-width:260px">${Object.entries(PAIRS).map(([k, v]) => `<option value="${k}" ${k === S.pair ? "selected" : ""}>${v}</option>`).join("")}</select></div><p class="muted">${K[S.pair.split("|")[1]].label} (up) against ${K[S.pair.split("|")[0]].label.toLowerCase()} (across). Dark lines are the targets.</p><div id="sc"></div><div class="lg"><span><i style="background:#dc3c3d;width:10px;border-radius:50%"></i>Clearly behind on one of the two</span><span><i style="background:var(--s1);width:10px;border-radius:50%"></i>Others</span></div></section>
      <section class="card w5"><h2>How to read it</h2><div class="prose"><p style="margin-top:6px"><b>Low ask rate:</b> the PCC is not asking. Coach the person.</p><p><b>High ask rate, few reviews:</b> the asking is fine. Fix the link or the hand-off.</p><p><b>Good purchases, few follow-ups:</b> patients trust the clinic but leave without the next date.</p><p><b>A whole clinic or city in one corner:</b> look for a shared cause before talking to anyone.</p></div></section></div>`;
    scatter($("#sc")); $("#pair").onchange = (e) => { S.pair = e.target.value; const y = scrollY; draw(); scrollTo(0, y); };
    $$("[data-s]").forEach((x) => (x.onclick = () => { S.sort = x.dataset.s; draw(); }));
    $$("[data-p]").forEach((x) => (x.onclick = () => { S.tab = "overview"; if (!S.picked) S.g = "W"; setScope(E.people().find((p) => p.name === x.dataset.p).scope); scrollTo(0, 0); }));
  }

  function method(main) {
    main.innerHTML = `<div class="lead"><h2>How it works</h2><p>Each number is a count divided by a count. This page shows the rules behind the colours, the score and the findings.</p></div><div class="grid"><section class="card w7"><h2>Colours and score</h2><p class="muted">Targets and weights here are illustrative.</p><div class="scroll"><table><thead><tr><th>KPI</th><th>Green</th><th>Yellow</th><th>Red</th><th>0 points at</th><th>Weight</th></tr></thead><tbody>${Object.values(K).map((k) => `<tr><td>${k.label}</td><td class="good">${k.target}%${k.target < 100 ? " and up" : ""}</td><td class="mid">${+(k.target * .9).toFixed(1)}% and up</td><td class="bad">below ${+(k.target * .9).toFixed(1)}%</td><td>${k.weight ? k.floor + "%" : "–"}</td><td>${k.weight || "Not scored"}</td></tr>`).join("")}</tbody></table></div></section>
      <section class="card w5 prose"><h2>The analysis</h2><h3>Score</h3><p>Points rise from 0 at the floor to full weight at the target. Extra credit stops at the target, so one strong KPI cannot hide a weak one. A missed audit or cash mismatch is always shown beside the score.</p><h3>Normal range</h3><p>A control chart. The range is three standard errors around the earlier average, so it is wider when few patients were seen. A point outside it is unlikely to be chance.</p><h3>What moved it</h3><p>A change is split into performance (the rate itself) and mix (volume shifting between stronger and weaker groups). The parts add up exactly to the change.</p><h3>Shared cause</h3><p>A clinic or city is called a shared cause when everyone in it is below target and it stays red after leaving out the weakest one.</p><h3>Clearly behind</h3><p>A person is listed only with at least ${M.low_volume_below} patients or orders, and when the upper end of the likely range is still under target.</p></section>
      <section class="card w12"><h2>What each line item means</h2><div class="scroll"><table><thead><tr><th>Line item</th><th style="text-align:left">Meaning</th></tr></thead><tbody>${M.sections.map((s) => `<tr><th colspan="2" style="padding-top:16px;font-weight:600">${s.title}</th></tr>` + s.rows.map((r) => `<tr><td>${r.label}</td><td style="text-align:left;white-space:normal">${r.meaning}</td></tr>`).join("")).join("")}</tbody></table></div></section></div>`;
  }

  /* ---------- reasons ---------- */
  const SAME = new Set(["purchased", "fu_booked", "leave_unplanned", "rev_not_asked"]);   // these move with a rate that already asks for a reason
  let mem = {}; try { mem = JSON.parse(localStorage.getItem("pcc-reasons") || "{}"); } catch (e) { /* storage blocked: keep reasons for this visit only */ }
  const rKey = (f) => [S.g, buckets(1)[0], scopeName(), f].join("|");
  const flagged = () => { const t = T(buckets(1)[0]); return M.sections.flatMap((s) => rowsOf(s).filter((r) => r.of && (r.rate || !SAME.has(r.field))).map((r) => { const v = E.pct(t[r.field], t[r.of]); return { s, r, v, n: t[r.field], d: t[r.of], st: E.status(v, r.target) }; })).filter((x) => x.st === "mid" || x.st === "bad"); };
  const count = () => { const n = flagged().filter((x) => !mem[rKey(x.r.field)]).length; $("#reasonsCount").textContent = n || ""; };
  $("#reasonsBtn").onclick = () => {
    const list = flagged(); $("#rScope").textContent = `${scopeName()}, ${nowWord().toLowerCase()}. ${list.length ? "Add the reason before the stand-up. Reasons are saved in this browser only." : "Everything with a target is green."}`;
    $("#rList").innerHTML = list.map((x, i) => `<div class="rc"><div class="hd"><label for="r${i}"><b>${esc(x.r.label)}</b> <span class="muted">${x.s.title}</span></label>${chip(x.st, f1(x.v))}</div><span class="muted small">${f0(x.n)} of ${f0(x.d)}, target ${x.r.target}%</span><textarea id="r${i}" placeholder="What happened?"></textarea></div>`).join("");
    list.forEach((x, i) => { const el = $("#r" + i), k = rKey(x.r.field); el.value = mem[k] || ""; el.oninput = () => { if (el.value.trim()) mem[k] = el.value; else delete mem[k]; try { localStorage.setItem("pcc-reasons", JSON.stringify(mem)); } catch (e) { /* as above */ } count(); }; });
    $("#reasons").showModal();
  };
  $("#rClose").onclick = () => $("#reasons").close();

  /* ---------- shell ---------- */
  function filters() {
    const opt = (el, all, list, v) => { el.innerHTML = `<option value="">${all}</option>` + list.map((x) => `<option ${x === v ? "selected" : ""}>${x}</option>`).join(""); };
    const { city, clinic, pcc } = S.scope, uniq = (k, s) => [...new Set(E.people(s).map((p) => (k === "pcc" ? p.name : p[k])))].sort();
    opt($("#city"), "All cities", uniq("city", {}), city); opt($("#clinic"), "All clinics", uniq("clinic", city ? { city } : {}), clinic); opt($("#pcc"), "All PCCs", uniq("pcc", clinic ? { clinic } : city ? { city } : {}), pcc);
    $$("#gran button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.g === S.g)); $$("#tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.t === S.tab));
  }
  $("#city").onchange = (e) => setScope(e.target.value ? { city: e.target.value } : {});
  $("#clinic").onchange = (e) => { const p = E.people().find((x) => x.clinic === e.target.value); setScope(p ? { city: p.city, clinic: p.clinic } : S.scope.city ? { city: S.scope.city } : {}); };
  $("#pcc").onchange = (e) => { const p = E.people().find((x) => x.name === e.target.value); const { pcc, ...up } = S.scope; setScope(p ? p.scope : up); };
  $$("#gran button").forEach((b) => (b.onclick = () => { S.g = b.dataset.g; S.picked = true; draw(); }));
  $$("#tabs button").forEach((b) => (b.onclick = () => { S.tab = b.dataset.t; if (!S.picked) S.g = S.tab === "compare" ? "M" : "W"; draw(); scrollTo(0, 0); }));
  const tip = $("#tip");
  const show = (e) => { const el = e.target.closest?.("[data-tip]"); if (!el) return tip.classList.remove("on"); tip.textContent = el.dataset.tip; const r = el.getBoundingClientRect(), x = e.clientX || r.left, y = e.clientY || r.bottom; tip.classList.add("on"); tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, x + 14)) + "px"; tip.style.top = (y + 18 + tip.offsetHeight > innerHeight ? y - tip.offsetHeight - 12 : y + 18) + "px"; };
  document.addEventListener("pointermove", show); document.addEventListener("focusin", show); document.addEventListener("click", show); document.addEventListener("scroll", () => tip.classList.remove("on"), true);
  function draw() { filters(); ({ overview, lines, compare, method })[S.tab]($("#main")); count(); }
  let w = innerWidth; addEventListener("resize", () => { if (E && innerWidth !== w) { w = innerWidth; draw(); } });

  /* ---------- data: the shared CSV, plus rows added in this browser ---------- */
  const FILE = "data/pcc_daily.csv", full = (d) => day(d) + " " + d.slice(0, 4), many = (n, s) => `${f0(n)} ${s}${n === 1 ? "" : "s"}`;
  const CFG = window.PCC_CONFIG?.sheet, clock = (t) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const sheet = { rows: null, at: 0, bad: [], error: "", busy: false, again: false, seen: "", api: null };                 // the live Google Sheet
  let base = [], baseText = null, mine = null, ready = null;     // mine = { replace, rows, at }
  const store = (mode, run) => new Promise((ok) => { try { const o = indexedDB.open("pcc-analytics", 1); o.onupgradeneeded = () => o.result.createObjectStore("kv"); o.onerror = () => ok(null); o.onsuccess = () => { try { const r = run(o.result.transaction("kv", mode).objectStore("kv")); r.onsuccess = () => ok(mode === "readonly" ? r.result : true); r.onerror = () => ok(null); } catch (e) { ok(null); } }; } catch (e) { ok(null); } });
  const current = () => (sheet.rows ? sheet.rows : !mine ? base : mine.replace ? mine.rows : L.merge(base, mine.rows).rows);

  function use(rows) {
    E = window.PCCEngine.create(L.pack(rows, F), M); LAST = E.dates.at(-1);
    const s = S.scope; if (!E.roster.some((r) => (!s.city || r.city === s.city) && (!s.clinic || r.clinic === s.clinic) && (!s.pcc || r.pcc === s.pcc))) S.scope = {};
    $("#asOf").textContent = `Data to ${full(LAST)}${sheet.rows ? `, live from Google Sheets. Read at ${clock(sheet.at)}` : mine ? ", including rows you added" : ", all synthetic"}.`;
    draw();
  }

  async function readFile() {
    try {
      const r = await fetch(FILE, { cache: "no-cache" }); if (!r.ok) throw 0;
      const text = await r.text(); if (text === baseText) return false;
      const p = L.parse(text, F), bad = p.errors.concat(p.errors.length ? [] : L.check(p.rows, M));
      if (bad.length) { console.error("pcc_daily.csv was not loaded:", bad.slice(0, 10)); if (base.length) return false; throw 0; }   // keep the last good data
      baseText = text; base = p.rows; return true;
    } catch (e) {
      if (base.length) return false;
      await new Promise((ok) => { const s = document.createElement("script"); s.src = "assets/data.js"; s.onload = s.onerror = ok; document.body.append(s); });
      if (window.PCC_DATA) base = L.unpack(window.PCC_DATA); return base.length > 0;
    }
  }

  function preview() {
    const text = $("#dText").value, replace = $("[name=dMode]:checked").value === "replace", out = $("#dResult"); ready = null; $("#dApply").disabled = true; out.replaceChildren();
    if (!text.trim()) return;
    const say = (cls, head, list = []) => { const b = document.createElement("div"); b.className = "note " + cls; const h = document.createElement("b"); h.textContent = head; b.append(h); if (list.length) { const u = document.createElement("ul"); list.forEach((x) => { const li = document.createElement("li"); li.textContent = x; u.append(li); }); b.append(u); } out.append(b); };
    const p = L.parse(text, F), next = replace ? { rows: p.rows, added: p.rows.length, changed: 0 } : L.merge(current(), p.rows), seen = new Set(), twice = p.rows.filter((r) => { const k = r.date + r.pcc, d = seen.has(k); seen.add(k); return d; }).map((r) => `${r.date} ${r.pcc}: appears twice`);
    const bad = p.errors.length ? p.errors : [...new Set([...twice, ...L.check(next.rows, M)])];
    if (bad.length) return say("bad", `Not applied. ${many(bad.length, "problem")} to fix:`, bad.slice(0, 6).concat(bad.length > 6 ? [`and ${bad.length - 6} more`] : []));
    const ds = p.rows.map((r) => r.date).sort(), names = new Set(current().map((r) => r.pcc)), fresh = [...new Set(p.rows.map((r) => r.pcc))].filter((n) => !names.has(n));
    say("good", `Checks passed: ${many(p.rows.length, "row")}, ${full(ds[0])} to ${full(ds.at(-1))}`, [replace ? "These rows will replace all current data" : `${many(next.added, "row")} added, ${many(next.changed, "row")} updated`, ...(fresh.length && !replace ? [`New PCCs: ${fresh.slice(0, 6).join(", ")}${fresh.length > 6 ? " and more" : ""}`] : []), ...(p.blanks ? [`${many(p.blanks, "blank cell")} counted as 0`] : [])]);
    ready = { replace, rows: p.rows }; $("#dApply").disabled = false;
  }

  /* ---------- live Google Sheet ---------- */
  const WHY = { needs_reauth: "Google needs you to sign in again. Reconnect Google Sheets in Claude's settings.", server_not_connected: "Google Sheets is not connected to this Claude account.", consent_required: "This page has not been allowed to read Google Sheets.", approval_required: "This page has not been allowed to read Google Sheets.", not_granted: "This page has not been allowed to read Google Sheets.", tool_error: "Google did not return the sheet. Check that it still exists and that you can open it.", rate_limited: "Google is busy. It will be read again shortly." };
  function sourceNote() {
    const el = $("#srcNote"); el.replaceChildren(); el.className = ""; if (!CFG || (!sheet.bad.length && !sheet.error && !(sheet.busy && !sheet.rows))) return;
    const b = document.createElement("b"), p = document.createElement("span"); el.className = "note " + (sheet.bad.length || sheet.error ? "mid" : "");
    if (sheet.bad.length && !sheet.error) { b.textContent = `The sheet has ${many(sheet.bad.length, "problem")}, so this is the last correct data. `; p.textContent = sheet.bad.slice(0, 2).join(". ") + (sheet.bad.length > 2 ? `, and ${sheet.bad.length - 2} more.` : "."); }
    else if (sheet.error) { b.textContent = sheet.rows ? "The sheet could not be read just now. " : "Showing the saved copy, not the live sheet. "; p.textContent = sheet.error; }
    else p.textContent = "Reading your Google Sheet…";
    el.append(b, p);
    if (sheet.error || sheet.bad.length) { const r = document.createElement("button"); r.className = "lk"; r.textContent = "Try again"; r.onclick = () => readSheet(); el.append(" ", r); }
  }
  async function cells(range) { const r = await sheet.api.callTool("Google Sheets", "get_values", { spreadsheetId: CFG.id, range: `'${CFG.feed}'!${range}` }, { cache: false }); return (r.payload?.values || []).map((x) => x[0] ?? ""); }
  /** Read rows a to b. If the answer is too large to pass on, read it in two halves. */
  async function block(a, b) {
    try { const v = await cells(`A${a}:A${b}`); while (v.length < b - a + 1) v.push(""); return v; }
    catch (e) { if (e?.code !== "response_too_large" || b - a < 50) throw e; const m = Math.floor((a + b) / 2); return [...(await block(a, m)), ...(await block(m + 1, b))]; }
  }
  async function readSheet() {
    if (!sheet.api) return; if (sheet.busy) { sheet.again = true; return; }
    sheet.busy = true; sourceNote();
    try {
      const n = Number(String((await cells("B1"))[0]).replace(/,/g, "")) || 0, size = 2000, jobs = [];
      for (let a = 1; a <= n; a += size) jobs.push(block(a, Math.min(n, a + size - 1)));
      const p = L.parse(L.fromFeed((await Promise.all(jobs)).flat()), F); sheet.error = ""; sheet.bad = p.errors.length ? p.errors : L.check(p.rows, M);
      if (!sheet.bad.length) { sheet.rows = p.rows; sheet.at = Date.now(); if (!$("#reasons").open) use(current()); }
    } catch (e) { sheet.error = WHY[e?.code] || "The sheet could not be reached. It will be tried again."; }
    sheet.busy = false; sourceNote(); sheetState(); if (sheet.again) { sheet.again = false; readSheet(); }
  }
  const sheetState = () => { $("#dSheetState").textContent = sheet.busy ? "Reading the sheet…" : sheet.bad.length && !sheet.error ? `${many(sheet.bad.length, "problem")} to fix: ${sheet.bad.slice(0, 4).join(". ")}` : sheet.error || (sheet.rows ? `Connected. ${f0(sheet.rows.length)} rows, ${full(E.dates[0])} to ${full(LAST)}, read at ${clock(sheet.at)}.` : "Not connected yet."); };
  async function connectSheet() {
    if (!CFG || !window.claude?.use) return;
    sheet.busy = true; sourceNote(); sheet.api = await window.claude.use("mcp"); sheet.busy = false;
    if (!sheet.api) { sheet.error = "This view cannot use your Google connection."; return sourceNote(); }
    await readSheet();
    // Google Drive says when the sheet last changed. That is one small call a minute; the rows are read again only after a change.
    let watching = false;
    sheet.api.watchTool("Google Drive", "get_file_metadata", { fileId: CFG.id, excludeContentSnippets: true }, (ev) => {
      if (ev.type !== "data") { watching = false; return; }
      watching = true; const t = ev.result.payload?.modifiedTime; if (t && t !== sheet.seen) { const first = !sheet.seen; sheet.seen = t; if (!first) readSheet(); }
    }, { refetchInterval: 60000 });
    setInterval(() => { if (!document.hidden && (!watching || sheet.error)) readSheet(); }, 5 * 60 * 1000);
  }
  if (CFG) { $("#dataBtn").textContent = "Data source"; $("#dTitle").textContent = "Data source"; $("#dSheet").hidden = false; $("#dManual").hidden = true; $("#dOpen").href = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(CFG.id)}/edit`; $("#dRead").onclick = async () => { const go = readSheet(); sheetState(); await go; }; }

  $("#dataBtn").onclick = () => {
    if (CFG) { $("#dNow").textContent = ""; sheetState(); return $("#data").showModal(); }
    $("#dNow").textContent = `Showing ${full(E.dates[0])} to ${full(LAST)}, ${E.roster.length} PCCs.${mine ? " Includes rows you added." : ""} Rows you add here are kept in this browser only.`; $("#dReset").hidden = !mine; $("#dResult").replaceChildren(); preview(); $("#data").showModal(); };
  $("#dClose").onclick = () => $("#data").close();
  $("#dText").oninput = preview; $$("[name=dMode]").forEach((r) => (r.onchange = preview));
  $("#dFile").onchange = async (e) => { const f = e.target.files[0]; if (f) { $("#dText").value = await f.text(); preview(); } };
  $("#dTemplate").onclick = async (e) => { const b = e.currentTarget, text = L.toText(current().filter((r) => r.date === LAST), F, "\t"); try { await navigator.clipboard.writeText(text); b.textContent = "Copied. Paste it into a sheet, then change the dates and numbers"; } catch (x) { $("#dText").value = text; preview(); b.textContent = "Copying is blocked here, so the template is in the box"; } };
  $("#dApply").onclick = async () => {
    if (!ready) return;
    mine = ready.replace ? { replace: true, rows: ready.rows, at: Date.now() } : { replace: !!mine?.replace, rows: L.merge(mine?.rows || [], ready.rows).rows, at: Date.now() };
    $("#dText").value = ""; $("#dFile").value = ""; $("#data").close(); use(current()); scrollTo(0, 0);
    if (!(await store("readwrite", (s) => s.put(mine, "mine")))) $("#asOf").textContent += " This browser cannot save them, so they last until you close the page.";
  };
  $("#dReset").onclick = async () => { mine = null; $("#data").close(); use(base); await store("readwrite", (s) => s.delete("mine")); };

  (async () => {
    [, mine] = await Promise.all([readFile(), store("readonly", (s) => s.get("mine"))]); mine = mine || null;
    if (mine && (mine.rows.some((r) => F.some((f) => typeof r[f] !== "number")) || L.check(current(), M).length)) mine = null;      // saved by an older version, or no longer fits the file
    if (!current().length) { $("#main").innerHTML = "<p>The data could not be loaded. Reload the page to try again.</p>"; return; }
    use(current()); connectSheet();
    setInterval(async () => { if (!sheet.rows && !document.hidden && !$("dialog[open]") && (await readFile())) use(current()); }, 5 * 60 * 1000);   // pick up a new CSV while the page is open
  })();
})();
