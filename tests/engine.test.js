// Run with: node --test "tests/*.test.js"
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const root = path.join(__dirname, "..");
const { create, monday } = require("../assets/engine.js");
global.window = {}; eval(fs.readFileSync(path.join(root, "assets/data.js"), "utf8"));
const E = create(window.PRM_DATA, window.PRM_METRICS), K = E.metrics.kpis;
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m || ""} ${a} vs ${b}`);
const lastW = E.keys.W.at(-1), prevW = E.keys.W.at(-2), lastM = E.keys.M.at(-1);

test("weeks start on Monday, across a month end", () => { assert.equal(monday("2026-11-01"), "2026-10-26"); assert.equal(monday("2026-11-02"), "2026-11-02"); });

test("colour rule boundaries", () => {
  assert.deepEqual([75, 74.9, 67.5, 67.4].map((v) => E.status(v, 75)), ["good", "mid", "mid", "bad"]);
  assert.deepEqual([0, 0.1].map((v) => E.status(v, 0)), ["good", "bad"]);
  assert.equal(E.status(null, 75), ""); assert.equal(E.status(50, null), "");
});

test("clinics add up to cities, and cities to the network, for every count", () => {
  for (const g of ["D", "W", "M"]) for (const b of E.keys[g].slice(-3)) {
    const all = E.totals(g, b), sum = {};
    for (const city of E.children()) for (const c of E.children(city.scope)) for (const p of E.children(c.scope)) { const t = E.totals(g, b, p.scope); for (const f in t) sum[f] = (sum[f] || 0) + t[f]; }
    assert.deepEqual(sum, all);
  }
});

test("change breakdown adds up exactly to the KPI's change", () => {
  for (const k in K) for (const s of [{}, { city: "Hyderabad" }, { city: "Pune", clinic: "River Bend" }]) {
    const d = E.decompose(k, "W", lastW, prevW, s); if (d) near(d.parts.reduce((a, p) => a + p.total, 0), d.change, k);
  }
});

test("score is 100 at target and 0 at the floor", () => {
  // Build counts that hit each KPI's level exactly. b2d is set through its denominator, because completed visits are also the base for "asked".
  const at = (key) => { const t = {}; for (const k in K) t[K[k].den] = 1000; for (const k in K) if (k !== "b2d") t[K[k].num] = 10 * K[k][key]; t.appt_booked = 1e5 / K.b2d[key]; return t; };
  near(E.score(at("target")).total, 100); near(E.score(at("floor")).total, 0);
});

test("control chart catches the planted drop at Pearl Square and not a steady clinic", () => {
  const hits = (clinic) => E.control("b2d", "W", { clinic }).points.filter((p) => p.recent && p.signal === "below").length;
  assert.ok(hits("Pearl Square") >= 1); assert.equal(hits("River Bend"), 0);
});

test("the diagnosis finds each planted situation in the last full month", () => {
  const has = (prm, text) => assert.ok(E.diagnose(E.totals("M", lastM, { prm })).some((d) => d.finding.includes(text)), prm + ": " + JSON.stringify(E.diagnose(E.totals("M", lastM, { prm }))));
  has("Devika", "Too few patients"); has("Lavanya", "not posted"); has("Falak", "follow-ups are not booked");
  has("Sahil", "left blank"); has("Tanvi", "weak on discipline"); has("Gopal", "audits");
});

test("a late courier shows as a city problem, a clinic drop as a clinic problem", () => {
  assert.deepEqual(E.shared("sla", "W", lastW).map((s) => s.name), ["Mumbai"]);
  assert.ok(E.shared("b2d", "W", lastW).some((s) => s.name === "Pearl Square"));
});

test("engine and SQL give the same monthly rates", () => {
  const rows = JSON.parse(execFileSync("python3", [path.join(root, "src/run_sql.py"), "--json", "01_monthly_kpis_by_clinic"], { encoding: "utf8" }));
  assert.equal(rows.length, 12 * E.keys.M.length);
  for (const r of rows) { const t = E.totals("M", r.month, { clinic: r.clinic }); for (const k of ["b2d", "d2p", "e2b", "review", "sla"]) assert.equal(E.rate(t, k).toFixed(2), r[k].toFixed(2), r.clinic + r.month + k); }
});
