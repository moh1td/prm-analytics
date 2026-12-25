// Run with: node --test "tests/*.test.js"
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const root = path.join(__dirname, "..");
const { create, monday } = require("../assets/engine.js"), L = require("../assets/loader.js");
// Tests use freshly generated sample data, not data/pcc_daily.csv, so updating that file never breaks them.
const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "pcc-")); execFileSync("python3", [path.join(root, "src/generate_data.py"), dir]);
global.window = {}; eval(fs.readFileSync(path.join(root, "assets/metrics.js"), "utf8"));
const M = window.PCC_METRICS, F = M.fields, read = (f) => L.parse(fs.readFileSync(path.join(dir, f), "utf8"), F), base = read("pcc_daily.csv").rows, next = read("next_week.csv").rows;
const E = create(L.pack(base, F), M), K = M.kpis;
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
  const has = (pcc, text) => assert.ok(E.diagnose(E.totals("M", lastM, { pcc })).some((d) => d.finding.includes(text)), pcc + ": " + JSON.stringify(E.diagnose(E.totals("M", lastM, { pcc }))));
  has("Devika", "Too few patients"); has("Lavanya", "not posted"); has("Falak", "follow-ups are not booked");
  has("Sahil", "left blank"); has("Tanvi", "weak on discipline"); has("Gopal", "audits");
});

test("a late courier shows as a city problem, a clinic drop as a clinic problem", () => {
  assert.deepEqual(E.shared("sla", "W", lastW).map((s) => s.name), ["Mumbai"]);
  assert.ok(E.shared("b2d", "W", lastW).some((s) => s.name === "Pearl Square"));
});

test("engine and SQL give the same monthly rates", () => {
  const rows = JSON.parse(execFileSync("python3", [path.join(root, "src/run_sql.py"), "--json", "01_monthly_kpis_by_clinic"], { encoding: "utf8", env: { ...process.env, PCC_DATA_DIR: dir } }));
  assert.equal(rows.length, 12 * E.keys.M.length);
  for (const r of rows) { const t = E.totals("M", r.month, { clinic: r.clinic }); for (const k of ["b2d", "d2p", "e2b", "review", "sla"]) assert.equal(E.rate(t, k).toFixed(2), r[k].toFixed(2), r.clinic + r.month + k); }
});

test("adding a week moves the dashboard on, and Pearl Square recovers", () => {
  const m = L.merge(base, next); assert.deepEqual([m.added, m.changed], [24 * 7, 0]); assert.deepEqual(L.check(m.rows, M), []);
  const N = create(L.pack(m.rows, F), M); assert.equal(N.dates.at(-1), "2026-12-05"); assert.equal(N.keys.W.at(-1), "2026-11-30");
  const b2d = (X) => X.rate(X.totals("W", X.keys.W.at(-1), { clinic: "Pearl Square" }), "b2d"); assert.ok(b2d(N) > b2d(E) + 8, `${b2d(E)} -> ${b2d(N)}`);
});

test("a correction replaces that PCC's day and nothing else", () => {
  const r = { ...base[0], task_closed: 0, task_overdue: 0 }, m = L.merge(base, [r]);
  assert.deepEqual([m.added, m.changed, m.rows.length], [0, 1, base.length]);
  const a = create(L.pack(m.rows, F), M).totals("M", "2026-04"), b = E.totals("M", "2026-04");
  assert.equal(b.task_closed - a.task_closed, base[0].task_closed); assert.equal(a.appt_booked, b.appt_booked);
});

test("rows pasted from a sheet read the same as the CSV, with Indian dates", () => {
  const day = next.slice(0, 24), text = L.toText(day, F, "\t").replaceAll("2026-11-29", "29/11/2026"); assert.deepEqual(L.parse(text, F).rows, day);
});

test("bad data is refused with a clear reason", () => {
  const one = (change) => L.toText([{ ...base[0], ...change }], F), first = (t) => L.parse(t, F).errors[0] || L.check(L.parse(t, F).rows, M)[0];
  assert.match(first(one({ date: "31/02/2026" })), /not a date/); assert.match(first(one({ appt_booked: "ten" })), /whole number/); assert.match(first(one({ appt_booked: -1 })), /whole number/);
  assert.match(first(one({ appt_booked: 99 })), /add up/); assert.match(first("date,city\n2026-01-01,Pune"), /Missing/); assert.match(L.check([base[0], base[0]], M)[0], /twice/);
});

test("the browser and Python run the same data checks", () => assert.deepEqual(L.check(base, M), []));

test("the sheet's feed tab reads the same as the CSV, and errors name the sheet row", () => {
  const lines = L.toText(next, F, "|").split("\n"); lines.splice(3, 0, "");                    // a blank row in the middle of the sheet
  assert.deepEqual(L.parse(L.fromFeed(lines), F).rows, next);
  const cols = lines[5].split("|"); cols[4] = "abc"; lines[5] = cols.join("|"); assert.match(L.parse(L.fromFeed(lines), F).errors[0], /^Row 6: appt_booked/);
});
