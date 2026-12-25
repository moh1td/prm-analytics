-- Rank PRMs inside their own city on done-to-purchase, last 28 days, with volume shown.
SELECT city, clinic, prm, SUM(rx_completed) AS prescriptions,
       ROUND(100.0 * SUM(buy_full + buy_partial) / SUM(rx_completed), 1) AS d2p_pct,
       RANK() OVER (PARTITION BY city ORDER BY 1.0 * SUM(buy_full + buy_partial) / SUM(rx_completed) DESC) AS rank_in_city
FROM prm_daily
WHERE date > date((SELECT MAX(date) FROM prm_daily), '-28 days')
GROUP BY prm
ORDER BY city, rank_in_city;
