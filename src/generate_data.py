"""Create synthetic daily counts for a fictional clinic chain. Nothing here is real.

Counts are simulated patient by patient, so they always reconcile (booked = completed +
cancelled + rescheduled + no-show). Eight situations are planted on purpose, listed in
STORIES, so the analysis has something to find and can be checked against a known answer.
"""
import csv
import random
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
START, END, NEXT = date(2026, 4, 1), date(2026, 11, 28), date(2026, 12, 5)
rng = random.Random(7)

CITIES = {"Bengaluru": ["Lakeside", "Garden Road", "Tech Park", "Old Market"],
          "Mumbai": ["Sea Link", "Mill Lane", "Station East"],
          "Hyderabad": ["Pearl Square", "Rock Garden", "Fort Road"],
          "Pune": ["River Bend", "College Lane"]}
NAMES = ["Aarti", "Bhavesh", "Charu", "Devika", "Eshan", "Falak", "Gopal", "Hina", "Ishaan", "Jaya", "Kiran", "Lavanya",
         "Manish", "Neelam", "Omkar", "Pallavi", "Qasim", "Rekha", "Sahil", "Tanvi", "Uday", "Varsha", "Waseem", "Yamini"]
STORIES = {
    "Pearl Square":  "Show-up falls from 9 November, for both PRMs: a clinic problem, not a person problem",
    "Mumbai":        "Quick-delivery orders run late from 16 November in every clinic: a courier problem",
    "Devika":        "Rarely asks patients for a review",
    "Lavanya":       "Asks, but few reviews are posted",
    "Falak":         "Purchases are good, follow-ups are not booked",
    "Sahil":         "Leaves purchase reasons blank",
    "Tanvi":         "Strong with patients, weak on attendance and tasks",
    "Gopal":         "Misses medicine audits and cash matching",
}


def binom(n, p):
    p = min(1, max(0, p))
    return sum(rng.random() < p for _ in range(n))


def split(n, weights):
    """Share n items out at random by weight."""
    out = [0] * len(weights)
    for i in rng.choices(range(len(weights)), weights, k=n):
        out[i] += 1
    return out


def person(name):
    g = lambda mid, sd: min(.99, max(.02, rng.gauss(mid, sd)))
    p = {"load": rng.uniform(8, 11.5), "quick": g(.91, .04), "reach": g(.66, .05), "show": g(.745, .025), "slot": g(.62, .10),
         "join": g(.92, .05), "recover": g(.83, .06), "buy": g(.79, .035), "reason": g(.93, .04), "fu": g(.86, .035),
         "card": g(.92, .04), "d0": g(.93, .04), "fee": g(.975, .012), "ask": g(.93, .035), "post": g(.38, .04), "resp": g(.94, .03),
         "sla": g(.945, .015), "audit": g(.985, .008), "cash": g(.985, .008), "task": g(.94, .02), "off": g(.008, .004), "time": g(.95, .025)}
    if name == "Devika": p["ask"] = .55
    if name == "Lavanya": p.update(ask=.97, post=.14)
    if name == "Falak": p.update(buy=.84, fu=.60, card=.62)
    if name == "Sahil": p["reason"] = .45
    if name == "Tanvi": p.update(show=.80, buy=.86, fu=.93, off=.08, time=.74, task=.74)
    if name == "Gopal": p.update(audit=.84, cash=.90)
    return p


def day_row(p, d, city, clinic, state):
    r = {}
    show = p["show"] - (.20 if clinic == "Pearl Square" and date(2026, 11, 9) <= d <= END else 0)
    booked = max(0, round(rng.gauss(p["load"] * (1.15 if d.weekday() == 5 else 1), 2)))
    reached = binom(booked, p["reach"])
    # Patients who answer the reminder are likelier to come.
    came_reached, came_other = binom(reached, show + .09), binom(booked - reached, show - .17)
    done, missed = came_reached + came_other, booked - came_reached - came_other
    ask_move, ask_cancel, _ = split(reached - came_reached, [.5, .3, .2])
    cancelled, moved, noshow = split(missed, [.25, .35, .40])
    r.update(appt_booked=booked, appt_completed=done, appt_cancelled=cancelled)
    r["resched_future"] = binom(moved, p["slot"] + .2); r["resched_nofuture"] = moved - r["resched_future"]
    r["noshow_future"] = binom(noshow, p["slot"] - .15); r["noshow_nofuture"] = noshow - r["noshow_future"]
    r.update(rem_created=booked, rem_within_1h=binom(booked, p["quick"]), rem_connected=reached,
             rem_conn_done=came_reached, rem_ask_resched=ask_move, rem_ask_cancel=ask_cancel)
    dn = binom(4, .16)
    rec = binom(dn, p["recover"]); same = binom(rec, .55)
    r.update(dnj_appts=dn, dnj_prm_joined=binom(dn, p["join"]), dnj_same_day=same, dnj_rebooked=rec - same)
    rx = binom(done, .82); buy = binom(rx, p["buy"]); full = binom(buy, .72); lost = rx - buy; told = binom(lost, p["reason"])
    a, b, c, e = split(told, [.42, .27, .13, .18])
    r.update(rx_completed=rx, buy_full=full, buy_partial=buy - full, nb_later=a, nb_not_interested=b, nb_left=c, nb_others=e, nb_not_recorded=lost - told)
    fu = binom(done, .78); given = binom(fu, p["card"]); by_prm = binom(given, .7); d0 = binom(fu, p["d0"]); conn = binom(d0, .72)
    r.update(fu_due=fu, fu_booked=binom(fu, p["fu"]), fu_card_due=fu, fu_card_prm=by_prm, fu_card_doctor=given - by_prm,
             d0_scheduled=fu, d0_completed=d0, d0_connected=conn, d0_booked=binom(conn, .6))
    r.update(fees_due=binom(done, .9)); r["fees_not_collected"] = binom(r["fees_due"], 1 - p["fee"])
    asked = binom(done, p["ask"]); already = binom(asked, .18); el = asked - already; posted = binom(el, p["post"]); g = binom(posted, .85)
    r.update(rev_asked=asked, rev_already=already, rev_google=g, rev_other=posted - g, rev_later=binom(el - posted, p["resp"]))
    tests, meds, quick = binom(done, .42), binom(done, .5), binom(done, .28)
    ok = binom(tests + meds, p["sla"]) + binom(quick, .30 if city == "Mumbai" and d >= date(2026, 11, 16) else p["sla"])
    pend = binom(tests + meds + quick - ok, .6); x, y, z = split(pend, [.6, .28, .12])
    r.update(ord_tests=tests, ord_meds=meds, ord_quick=quick, ord_in_sla=ok, pend_0_24=x, pend_24_48=y, pend_48p=z)
    mm = binom(3, .07); audit = binom(1, p["audit"])
    r.update(audit_due=1, audit_done=audit, mismatch_count=mm, mismatch_open=binom(mm, .25), mismatch_value=sum(rng.randint(80, 900) for _ in range(mm)))
    cash = binom(1, p["cash"])
    r.update(cash_days=1, cash_matched=cash, cash_variance=0 if cash else rng.randint(5, 80) * 10, deposit_pending=0 if cash else binom(1, .6))
    t = rng.randint(9, 16); cl = binom(t, p["task"])
    r.update(task_due=t, task_closed=cl, task_overdue=binom(t - cl, .7))
    on = binom(1, p["time"])
    r.update(att_working=1, att_present=1, att_on_time=on, att_late=1 - on, leave_planned=0, leave_unplanned=0, att_weekly_off=0)
    return r


def main():
    people, i = [], 0
    for city, clinics in CITIES.items():
        for clinic in clinics:
            for k in range(2):
                people.append({"city": city, "clinic": clinic, "prm": NAMES[i], "off": (6, 2)[k], "p": person(NAMES[i])}); i += 1
    template = day_row(people[0]["p"], START, "Pune", "River Bend", None)
    rows, d = [], START
    while d <= NEXT:
        for q in people:
            base = {"date": d.isoformat(), "city": q["city"], "clinic": q["clinic"], "prm": q["prm"]}
            if d.weekday() == q["off"]:
                r = {**dict.fromkeys(template, 0), "att_weekly_off": 1}
            elif rng.random() < .03:
                r = {**dict.fromkeys(template, 0), "att_working": 1, "leave_planned": 1}
            elif rng.random() < q["p"]["off"]:
                r = {**dict.fromkeys(template, 0), "att_working": 1, "leave_unplanned": 1}
            else:
                r = day_row(q["p"], d, q["city"], q["clinic"], None)
            rows.append({**base, **r})
        d += timedelta(days=1)
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data"
    cut = END.isoformat()
    # next_week.csv carries on from the main file, to try an update with.
    for name, part in [("prm_daily.csv", [r for r in rows if r["date"] <= cut]), ("next_week.csv", [r for r in rows if r["date"] > cut])]:
        with open(out / name, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(part)
        print(f"{name}: {len(part)} rows, {len(rows[0])} columns, {len(people)} PRMs")


if __name__ == "__main__":
    main()
