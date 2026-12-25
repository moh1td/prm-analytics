/* PCC Analytics: calculation engine. Pure functions, no page code, so it runs in Node tests too. */
(function (root) {
  const DAY = 864e5;
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const monday = (d) => { const t = Date.parse(d); return iso(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY); };
  const bucketOf = { D: (d) => d, W: monday, M: (d) => d.slice(0, 7) };

  function create(data, metrics) {
    const { dates, roster, values } = data, P = roster.length, fields = Object.keys(values), K = metrics.kpis;
    const cube = {}, keys = {};
    for (const g of ["D", "W", "M"]) {
      cube[g] = new Map();
      dates.forEach((d, i) => {
        const b = bucketOf[g](d);
        if (!cube[g].has(b)) cube[g].set(b, roster.map(() => Object.fromEntries(fields.map((f) => [f, 0]))));
        const cell = cube[g].get(b);
        for (let p = 0; p < P; p++) for (const f of fields) cell[p][f] += values[f][i * P + p];
      });
      keys[g] = [...cube[g].keys()].sort();
    }

    const inScope = (r, s) => (!s.city || r.city === s.city) && (!s.clinic || r.clinic === s.clinic) && (!s.pcc || r.pcc === s.pcc);

    /** Add up raw counts for a scope and period, then work out the derived counts. */
    function totals(g, bucket, scope = {}) {
      const t = Object.fromEntries(fields.map((f) => [f, 0]));
      const cell = cube[g].get(bucket);
      if (cell) roster.forEach((r, p) => { if (inScope(r, scope)) for (const f of fields) t[f] += cell[p][f]; });
      for (const [name, terms] of Object.entries(metrics.derived)) t[name] = terms.reduce((a, [sign, f]) => a + (sign === "+" ? t[f] : -t[f]), 0);
      return t;
    }

    const pct = (a, b) => (b > 0 ? (100 * a) / b : null);
    const rate = (t, k) => pct(t[K[k].num], t[K[k].den]);

    /** Green meets the target, yellow is at least 90% of it, red is below that. A 0% target is green only at 0. */
    function status(v, target) {
      if (v === null || v === undefined || target === null || target === undefined) return "";
      if (target === 0) return v <= 0 ? "good" : "bad";
      const r = v / target;
      return r >= 1 - 1e-9 ? "good" : r >= metrics.colour_rule.yellow_from - 1e-9 ? "mid" : "bad";
    }

    /** Red, and by more than chance: even the upper end of the likely range (one-sided 95%) is under target. */
    function clearlyRed(t, k) {
      const v = rate(t, k), n = t[K[k].den];
      if (v === null || n < metrics.low_volume_below || status(v, K[k].target) !== "bad") return false;
      return v + 1.645 * Math.sqrt((v * (100 - v)) / n) < K[k].target;
    }

    /** The groups one level below a scope: cities, then clinics, then PCCs. */
    function children(scope = {}) {
      const level = scope.pcc ? null : scope.clinic ? "pcc" : scope.city ? "clinic" : "city";
      if (!level) return [];
      return [...new Set(roster.filter((r) => inScope(r, scope)).map((r) => r[level]))].map((name) => {
        const r = roster.find((x) => x[level] === name);
        const s = { city: r.city }; if (level !== "city") s.clinic = r.clinic; if (level === "pcc") s.pcc = r.pcc;
        return { name, level, scope: s };
      });
    }
    const people = (scope = {}) => roster.filter((r) => inScope(r, scope)).map((r) => ({ name: r.pcc, clinic: r.clinic, city: r.city, scope: { city: r.city, clinic: r.clinic, pcc: r.pcc } }));

    /** What each KPI's gap to target is worth in patients, orders or days. */
    function opportunity(t) {
      return Object.entries(K).map(([k, d]) => {
        const v = rate(t, k), den = t[d.den];
        return { k, value: v, target: d.target, status: status(v, d.target), missed: v === null ? 0 : Math.max(0, (d.target / 100) * den - t[d.num]), den };
      }).sort((a, b) => b.missed - a.missed);
    }

    /** Split a KPI's change into performance (rates moved) and mix (volume moved between groups). Adds up exactly. */
    function decompose(k, g, now, before, scope = {}) {
      const A = totals(g, now, scope), B = totals(g, before, scope), { num, den } = K[k];
      const R1 = rate(A, k), R0 = rate(B, k);
      if (R1 === null || R0 === null) return null;
      const parts = children(scope).map((c) => {
        const a = totals(g, now, c.scope), b = totals(g, before, c.scope);
        const s1 = a[den] / A[den], s0 = b[den] / B[den], r0 = pct(b[num], b[den]) ?? R0, r1 = pct(a[num], a[den]) ?? r0;
        const performance = s1 * (r1 - r0), mix = (s1 - s0) * (r0 - R0);
        return { ...c, now: a[den] ? r1 : null, before: b[den] ? r0 : null, performance, mix, total: performance + mix };
      });
      return { now: R1, before: R0, change: R1 - R0, parts: parts.sort((x, y) => x.total - y.total) };
    }

    /** p-chart. Limits are three standard errors around the average of the earlier periods, so they widen when volume is low. */
    function control(k, g, scope = {}, n = 24, recent = g === "D" ? 14 : g === "W" ? 4 : 1) {
      const pts = keys[g].slice(-n).map((b) => { const t = totals(g, b, scope); return { bucket: b, num: t[K[k].num], den: t[K[k].den], value: rate(t, k) }; }).filter((p) => p.den > 0);
      const base = pts.slice(0, Math.max(1, pts.length - recent));
      const centre = base.reduce((a, p) => a + p.num, 0) / base.reduce((a, p) => a + p.den, 0);
      pts.forEach((p, i) => {
        const se = Math.sqrt((centre * (1 - centre)) / p.den);
        p.low = Math.max(0, 100 * (centre - 3 * se)); p.high = Math.min(100, 100 * (centre + 3 * se));
        p.signal = p.value < p.low - 1e-9 ? "below" : p.value > p.high + 1e-9 ? "above" : "";
        p.recent = i >= pts.length - recent;
      });
      return { centre: 100 * centre, points: pts };
    }

    /** Score out of 100. Points run from 0 at the KPI's floor to its full weight at target. KPIs with no activity are left out. */
    function score(t) {
      let got = 0, max = 0; const points = {};
      for (const [k, d] of Object.entries(K)) {
        const v = rate(t, k);
        if (!d.weight || v === null) continue;
        points[k] = d.weight * Math.min(1, Math.max(0, (v - d.floor) / (d.target - d.floor)));
        got += points[k]; max += d.weight;
      }
      const total = max ? (100 * got) / max : null, B = metrics.score_bands;
      return { total, points, status: total === null ? "" : total >= B.green ? "good" : total >= B.yellow ? "mid" : "bad",
        flags: [["audit", "Audit"], ["cash", "Cash"]].filter(([k]) => rate(t, k) !== null && rate(t, k) < 100).map((x) => x[1]) };
    }

    /** Turn patterns across KPIs into a likely cause and a next step. */
    function diagnose(t) {
      const v = Object.fromEntries(Object.keys(K).map((k) => [k, rate(t, k)])), st = (k) => status(v[k], K[k].target);
      const enough = (k, n = metrics.low_volume_below) => t[K[k].den] >= n, red = (k) => clearlyRed(t, k);
      const blank = pct(t.nb_not_recorded, t.not_purchased), out = [], p = (x) => Math.round(x) + "%";
      const add = (k, level, finding, action, evidence) => out.push({ k, level, finding, action, evidence });
      if (t.audit_due - t.audit_done >= 2 && v.audit < 90) add("audit", "bad", "Medicine audits are being missed", "Escalate the same day", `Audit done ${p(v.audit)}`);
      if (t.cash_days - t.cash_matched >= 2 && v.cash < 95) add("cash", "bad", "Cash does not match at closing", "Escalate the same day", `Matched ${p(v.cash)}`);
      if (red("b2d")) add("b2d", "bad", "Bookings are not turning into visits", "Call and rebook patients without a future slot", `Book to done ${p(v.b2d)}`);
      if (red("ask")) add("ask", "bad", "Too few patients are asked for a review", "Coach on asking every patient", `Asked ${p(v.ask)}`);
      if (red("review") && st("ask") !== "bad") add("review", "bad", "Asked, but reviews are not posted", "Check the review link and hand-off, not the person", `Asked ${p(v.ask)}, given ${p(v.review)}`);
      if (red("e2b") && st("d2p") !== "bad") add("e2b", "bad", "Patients buy, but follow-ups are not booked", "Give the card and book before the patient leaves", `Purchase ${p(v.d2p)}, follow-ups ${p(v.e2b)}`);
      if (red("d2p")) add("d2p", "bad", "Prescriptions are not turning into purchases", "Read the recorded reasons and call back those who will buy later", `Purchase ${p(v.d2p)}`);
      if (t.not_purchased >= 8 && blank >= 25) add("blank", "mid", "Reasons for not buying are left blank", "Fix recording first: demand cannot be judged yet", `${p(blank)} of reasons blank`);
      if (red("sla")) add("sla", "bad", "Orders are running late", "Check if nearby clinics are late too: it may be the courier", `On time ${p(v.sla)}`);
      if (enough("tasks") && st("b2d") === "good" && st("d2p") === "good" && (red("tasks") || red("attendance"))) add("tasks", "mid", "Good with patients, weak on discipline", "Fix tasks and attendance before promotion", `Tasks ${p(v.tasks)}, attendance ${p(v.attendance)}`);
      return out;
    }

    /** Red as a group, everyone below target, and still red without the weakest member: a shared cause, not one person's to fix. */
    function shared(k, g, bucket, within = {}) {
      const out = [], { num, den, target } = K[k];
      const check = (c) => {
        const t = totals(g, bucket, c.scope);
        const each = children(c.scope).map((x) => totals(g, bucket, x.scope)).filter((x) => x[den] > 0).sort((x, y) => rate(x, k) - rate(y, k));
        if (each.length < 2 || !clearlyRed(t, k) || rate(each.at(-1), k) >= target) return false;
        if (status(pct(t[num] - each[0][num], t[den] - each[0][den]), target) !== "bad") return false;
        out.push({ level: c.level, name: c.name, city: c.scope.city, scope: c.scope, n: each.length, value: rate(t, k), k });
        return true;
      };
      if (within.pcc) return out;
      if (within.clinic) check({ level: "clinic", name: within.clinic, scope: within });
      else for (const city of within.city ? [{ level: "city", name: within.city, scope: { city: within.city } }] : children()) if (!check(city)) children(city.scope).forEach(check);
      return out;
    }

    /** Show-up for patients the reminder call reached, against those it did not. */
    function reminderEffect(t) {
      return { reached: pct(t.rem_conn_done, t.rem_connected), missed: pct(t.appt_completed - t.rem_conn_done, t.rem_created - t.rem_connected), nReached: t.rem_connected, nMissed: t.rem_created - t.rem_connected };
    }

    return { metrics, roster, dates, keys, totals, pct, rate, status, children, people, opportunity, decompose, control, score, clearlyRed, diagnose, shared, reminderEffect };
  }
  const api = { create, monday };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PCCEngine = api;
})(typeof window === "undefined" ? globalThis : window);
