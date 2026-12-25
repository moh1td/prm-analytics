-- Which clinics moved most on book-to-done, latest week against the week before?
WITH weekly AS (
  SELECT clinic, date(date, 'weekday 0', '-6 days') AS week,
         100.0 * SUM(appt_completed) / SUM(appt_booked) AS b2d
  FROM prm_daily
  GROUP BY clinic, week
), compared AS (
  SELECT *, LAG(b2d) OVER (PARTITION BY clinic ORDER BY week) AS before,
         ROW_NUMBER() OVER (PARTITION BY clinic ORDER BY week DESC) AS latest
  FROM weekly
)
SELECT clinic, week, ROUND(before, 1) AS before_pct, ROUND(b2d, 1) AS now_pct, ROUND(b2d - before, 1) AS change_pts
FROM compared
WHERE latest = 1
ORDER BY change_pts;
