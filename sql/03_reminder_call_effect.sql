-- Do patients who answer the reminder call come more often? By city, last 8 weeks.
-- This is an association: people who pick up the phone may be likelier to come anyway.
SELECT city,
       ROUND(100.0 * SUM(rem_conn_done) / SUM(rem_connected), 1) AS came_if_reached_pct,
       ROUND(100.0 * SUM(appt_completed - rem_conn_done) / SUM(rem_created - rem_connected), 1) AS came_if_not_reached_pct
FROM pcc_daily
WHERE date > date((SELECT MAX(date) FROM pcc_daily), '-56 days')
GROUP BY city;
