/* Reads, checks and merges daily data. Pure functions, shared by the page and the tests. */
(function (root) {
  const KEYS = ["date", "city", "clinic", "pcc"];

  /** Split CSV, or rows pasted from Google Sheets or Excel (tab separated). Handles quoted cells. */
  function split(text) {
    text = text.replace(/^\uFEFF/, "").trimEnd();
    const sep = text.split("\n", 1)[0].includes("\t") ? "\t" : ",", rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i <= text.length; i++) {
      const c = text[i];
      if (q) { if (c === undefined) q = false; else if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; continue; } else if (c === '"') { q = false; continue; } else { cell += c; continue; } }
      if (c === '"' && cell === "") q = true;
      else if (c === sep) { row.push(cell.trim()); cell = ""; }
      else if (c === "\n" || c === undefined) { row.push(cell.trim()); if (row.some((x) => x !== "")) rows.push(row); row = []; cell = ""; }
      else if (c !== "\r") cell += c;
    }
    return rows;
  }

  /** Accepts 2026-11-28, 28/11/2026 and 28-11-2026 (day first). Anything else, or a date that does not exist, is refused. */
  function toDate(s) {
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s), y, mo, d;
    if (m) [, y, mo, d] = m; else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s))) [, d, mo, y] = m; else return null;
    const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`, t = new Date(iso + "T00:00:00Z");
    return !isNaN(t) && t.toISOString().slice(0, 10) === iso ? iso : null;
  }

  /** One joined line per sheet row, as the Dashboard feed tab gives them. Blank rows stay, so row numbers match the sheet. */
  const fromFeed = (lines) => lines.map((l) => (l ? String(l).split("|").map((c) => c.trim()) : null));

  /** Text, or rows already split, to checked rows. Returns every problem found, in words a non-technical person can act on. */
  function parse(text, fields) {
    const grid = Array.isArray(text) ? text : split(text), errors = [], rows = []; let blanks = 0;
    if (!grid[0] || !grid.slice(1).some(Boolean)) return { rows, errors: ["No data rows found. Include the heading row and at least one row under it."], blanks };
    const head = grid[0].map((h) => h.toLowerCase()), missing = [...KEYS, ...fields].filter((f) => !head.includes(f));
    if (missing.length) return { rows, errors: [`Missing ${missing.length} column${missing.length > 1 ? "s" : ""}: ${missing.slice(0, 8).join(", ")}${missing.length > 8 ? " and more" : ""}. Copy the headings from the template.`], blanks };
    const at = Object.fromEntries([...KEYS, ...fields].map((f) => [f, head.indexOf(f)]));
    grid.slice(1).forEach((g, i) => {
      if (!g) return;
      const r = { date: toDate(g[at.date] || "") }, where = `Row ${i + 2}`;
      if (!r.date) errors.push(`${where}: "${g[at.date] || ""}" is not a date. Use 2026-11-28 or 28/11/2026`);
      for (const k of KEYS.slice(1)) { r[k] = g[at[k]] || ""; if (!r[k]) errors.push(`${where}: ${k} is empty`); }
      for (const f of fields) {
        const s = (g[at[f]] || "").replace(/,/g, ""); if (s === "") { blanks++; r[f] = 0; continue; }
        if (!/^\d+(\.0+)?$/.test(s)) errors.push(`${where}: ${f} is "${g[at[f]]}", but it must be a whole number, 0 or more`);
        r[f] = Math.round(Number(s)) || 0;
      }
      rows.push(r);
    });
    return { rows, errors, blanks };
  }

  /** The parts must add up, or the dashboard cannot be trusted. Mirrors problems() in src/build.py. */
  function check(rows, M) {
    const out = [], seen = new Set(), home = {};
    const pairs = [...new Set([...M.sections.flatMap((s) => s.rows.filter((r) => r.of).map((r) => r.field + "|" + r.of)), ...Object.values(M.kpis).map((k) => k.num + "|" + k.den)])].map((p) => p.split("|"));
    for (const r of rows) {
      const w = `${r.date} ${r.pcc}`, v = { ...r };
      for (const [n, terms] of Object.entries(M.derived)) v[n] = terms.reduce((a, [s, f]) => a + (s === "+" ? v[f] : -v[f]), 0);
      if (seen.has(w)) out.push(`${w}: appears twice`); seen.add(w);
      const place = r.clinic + ", " + r.city;
      if (home[r.pcc] && home[r.pcc] !== place) out.push(`${r.pcc} is listed under both ${home[r.pcc]} and ${place}. Give each PCC one clinic and a unique name`); home[r.pcc] = place;
      for (const n in M.derived) if (v[n] < 0) out.push(`${w}: ${n} comes to less than zero`);
      for (const [a, b] of pairs) if (v[a] > v[b]) out.push(`${w}: ${a} (${v[a]}) is more than ${b} (${v[b]})`);
      if (v.appt_booked !== v.appt_completed + v.appt_cancelled + v.resched_total + v.noshow_total) out.push(`${w}: completed, cancelled, rescheduled and no-shows do not add up to appt_booked`);
      if (v.not_purchased !== v.nb_later + v.nb_not_interested + v.nb_left + v.nb_others + v.nb_not_recorded) out.push(`${w}: the reasons for not buying do not add up`);
      if (v.att_working !== v.att_present + v.leave_planned + v.leave_unplanned) out.push(`${w}: attendance does not add up`);
    }
    return [...new Set(out)];
  }

  /** New rows replace old ones for the same PCC and day. Everything else is kept. */
  function merge(base, extra) {
    const m = new Map(base.map((r) => [r.date + "|" + r.pcc, r])); let added = 0, changed = 0;
    for (const r of extra) { const k = r.date + "|" + r.pcc; if (m.has(k)) changed++; else added++; m.set(k, r); }
    return { rows: [...m.values()], added, changed };
  }

  /** Rows to the compact shape the engine reads. A PCC with no row on a day counts as zero that day. */
  function pack(rows, fields) {
    const dates = [...new Set(rows.map((r) => r.date))].sort(), people = new Map();
    for (const r of rows) if (!people.has(r.pcc)) people.set(r.pcc, { city: r.city, clinic: r.clinic, pcc: r.pcc });
    const roster = [...people.values()], P = roster.length, di = new Map(dates.map((d, i) => [d, i])), pi = new Map(roster.map((r, i) => [r.pcc, i]));
    const values = Object.fromEntries(fields.map((f) => [f, new Array(dates.length * P).fill(0)]));
    for (const r of rows) { const i = di.get(r.date) * P + pi.get(r.pcc); for (const f of fields) values[f][i] = r[f]; }
    return { dates, roster, values };
  }

  const unpack = (d) => d.dates.flatMap((date, i) => d.roster.map((r, p) => ({ date, ...r, ...Object.fromEntries(Object.entries(d.values).map(([f, v]) => [f, v[i * d.roster.length + p]])) })));
  const toText = (rows, fields, sep = ",") => [[...KEYS, ...fields].join(sep), ...rows.map((r) => [...KEYS, ...fields].map((k) => (/[",\n\t]/.test(r[k]) ? `"${String(r[k]).replace(/"/g, '""')}"` : r[k])).join(sep))].join("\n");

  const api = { KEYS, fromFeed, parse, check, merge, pack, unpack, toText };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PCCLoader = api;
})(typeof window === "undefined" ? globalThis : window);
