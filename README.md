# PCC Analytics for Health & Wellness Co.

A performance dashboard for Patient Care Coordinators (PCCs), who run the front desk of a clinic. It shows where patients are lost between booking and follow-up, whether a change is real, and whether to fix a person, a clinic or a process.

**[Open the live dashboard](https://moh1td.github.io/pcc-analytics/)**

[![Overview](docs/overview.png)](https://moh1td.github.io/pcc-analytics/)

**Everything here is synthetic.** Health & Wellness Co. is a placeholder name. The clinics, staff and all numbers are invented. Targets and weights are illustrative. No employer or patient data is used.

## The problem

A PCC looks after bookings, reminders, purchases, follow-ups, stock and cash. Clinic chains often track this in daily sheets. Those show what happened, but not why it happened or who should act.

## What it answers

| Question | How the dashboard answers it |
|---|---|
| Are we on target? | 12 KPIs, coloured green, yellow or red by one rule |
| Is this change real? | Control chart with a normal range that widens when volume is low |
| What moved the number? | Change split into performance and patient mix, adding up exactly |
| Is it the person or the system? | Shared-cause check across a clinic or city before anyone is named |
| Where do we start? | A ranked action list, and what reaching each target is worth in patients |
| Who is doing well? | A score out of 100, with audit and cash flags shown beside it |

Every one of the 81 line items opens from city to clinic to PCC, by day, week or month. Yellow and red metrics ask for a reason before the stand-up.

![PCC scorecard](docs/compare.png)

## It runs on live data

The dashboard reads `data/pcc_daily.csv` each time it opens and recalculates everything in the browser. Nothing on the page is a fixed picture. There are three ways to update it:

1. **In the page.** Click **Update data**, then choose a CSV or paste rows from Google Sheets or Excel. Try it with `data/next_week.csv`: Pearl Square's show-up recovers. These rows stay in your browser only.
2. **For everyone.** Replace or extend `data/pcc_daily.csv` in this repository. The page picks up the new file when it is opened or reloaded, and checks again every five minutes while it is open.
3. **From a Google Sheet, inside Claude.** Set the sheet in `assets/config.js`. The page reads it with the viewer's own Google connection, checks once a minute whether it changed, and recalculates.

Each update is checked first: headings, dates, whole numbers, duplicates, and that the parts add up. Bad data is refused with the row and the reason. GitHub Actions runs the same checks on every change.

## Design decisions

- **Colour rule.** Green meets the target, yellow is at least 90% of it, red is below that. Each colour also has a shape, so it works without colour vision.
- **Score from a floor, not from zero.** Dividing each rate by its target puts everyone between 92 and 99 in November. Scoring from a floor spreads the same people from 80 to 98.
- **No credit above target.** One strong KPI cannot hide a weak one.
- **Do not blame people for noise.** A person is listed only with at least 20 cases and a gap larger than chance would explain.
- **Only three items say "Act now".** They are ranked by size of gap, weight and how recent the drop is. If everything is urgent, nothing is.
- **Open on the clearest drop.** The first chart shows the clinic whose results fell furthest below their own normal range, not an average that hides it.
- **Shared causes first.** If a whole city's orders are late, the courier is the likelier cause.

## Checked against known answers

The data generator plants eight situations, such as a clinic whose show-up drops from 9 November and a PCC who rarely asks for reviews. The tests confirm that the dashboard finds them, that totals reconcile at every level, and that the JavaScript engine and SQL give the same rates.

## Run it

Open `index.html` in a browser, or run `python3 -m http.server` in this folder so that it reads the CSV directly. To rebuild and test (Python 3.10+, Node 22+, no packages to install):

```
python3 src/define_metrics.py      # line items, formulas, targets -> metrics.json
python3 src/generate_data.py       # resets data/ to the synthetic sample
python3 src/build.py               # data checks, then assets/data.js
python3 src/run_sql.py             # the four SQL analyses
node --test "tests/*.test.js"
```

| Path | What it holds |
|---|---|
| `src/define_metrics.py` | The single definition of every metric |
| `data/pcc_daily.csv` | One row for each PCC and day: the only file to update |
| `assets/loader.js` | Reads, checks and merges new data |
| `assets/engine.js` | Calculations: rates, control limits, change breakdown, score, findings |
| `assets/app.js` | The page |
| `sql/` | Joins, window functions and ranking on the same data |

## Limits

- Reminder calls and show-up are linked in the data, but that does not prove the call causes the visit.
- The normal range assumes patients behave independently, so it is a guide, not a verdict.
- Reasons and rows added in the page are saved in that browser. Sharing them across a team would need a database and sign-in.
- Keep real company or patient data out of this repository.

## My role

I designed the product: the problem, the KPIs, the line-item structure, the colour rules, the drill-down and the diagnosis logic. The code was written with AI assistance (Claude).

Mohit Diwakar
