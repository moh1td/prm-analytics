-- Main KPIs by clinic and month. Counts are summed first, then divided.
SELECT substr(date, 1, 7) AS month, city, clinic,
       100.0 * SUM(appt_completed)            / SUM(appt_booked)                      AS b2d,
       100.0 * SUM(buy_full + buy_partial)    / SUM(rx_completed)                     AS d2p,
       100.0 * SUM(fu_booked)                 / SUM(fu_due)                           AS e2b,
       100.0 * SUM(rev_google + rev_other)    / SUM(rev_asked - rev_already)          AS review,
       100.0 * SUM(ord_in_sla)                / SUM(ord_tests + ord_meds + ord_quick) AS sla
FROM prm_daily
GROUP BY month, clinic
ORDER BY month, city, clinic;
