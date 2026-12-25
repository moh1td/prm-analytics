"""The single definition of every line item. Writes metrics.json, which the dashboard,
the tests and the SQL checks all read, so a formula or target is changed in one place.

Row: (indent, label, field, out_of, target %, leak, meaning)
  target None = not coloured, target 0 = lower is better, leak = patients or money being lost.
"""
import json
from pathlib import Path

N = None
SECTIONS = [
 ("b2d", "Offline booking", "Patient journey", "b2d", [
  (0, "Appointments booked", "appt_booked", N, N, 0, "Offline appointments booked for the period."),
  (0, "Completed", "appt_completed", "appt_booked", N, 0, "Booked appointments where the consultation was done."),
  (0, "Cancelled", "appt_cancelled", "appt_booked", N, 0, "Booked appointments that were cancelled."),
  (0, "Rescheduled", "resched_total", "appt_booked", N, 0, "Booked appointments moved to another time."),
  (1, "With future slot", "resched_future", "resched_total", N, 0, "Rescheduled and already holding a new date."),
  (1, "Without future slot", "resched_nofuture", "resched_total", 0, 1, "Rescheduled with no new date. These patients are at risk of being lost."),
  (0, "No-shows", "noshow_total", "appt_booked", N, 0, "Patients who did not turn up."),
  (1, "With future slot", "noshow_future", "noshow_total", N, 0, "No-shows who have since been given a new appointment."),
  (1, "Without future slot", "noshow_nofuture", "noshow_total", 0, 1, "No-shows with no new appointment. These patients are at risk of being lost.")]),
 ("rem", "Reminder calls", "Patient journey", N, [
  (0, "Tasks created", "rem_created", N, N, 0, "Reminder calls created, one for each booked appointment."),
  (0, "Attempted within 1 hour", "rem_within_1h", "rem_created", 90, 0, "Reminder tasks called within an hour of being created."),
  (0, "Connected", "rem_connected", "rem_created", 65, 0, "Reminder calls the patient answered."),
  (1, "Connected and consultation done", "rem_conn_done", "rem_connected", N, 0, "Patients reached on the reminder call who then came."),
  (1, "Asked to reschedule", "rem_ask_resched", "rem_connected", N, 0, "Patients reached who asked to move the appointment."),
  (1, "Asked to cancel", "rem_ask_cancel", "rem_connected", N, 0, "Patients reached who asked to cancel."),
  (0, "Not connected", "rem_not_connected", "rem_created", N, 1, "Reminder tasks where the patient could not be reached.")]),
 ("dnj", "Doctor no-show recovery", "Patient journey", "recovered", [
  (0, "Appointments the doctor missed", "dnj_appts", N, N, 0, "Online appointments the doctor did not join."),
  (0, "PRM joined the call", "dnj_prm_joined", "dnj_appts", 100, 0, "Missed appointments where the PRM joined to look after the patient."),
  (0, "Completed the same day", "dnj_same_day", "dnj_appts", N, 0, "Completed the same day with another doctor."),
  (0, "Rebooked", "dnj_rebooked", "dnj_appts", N, 0, "Patients given a new appointment."),
  (0, "Not recovered", "dnj_lost", "dnj_appts", 0, 1, "Neither completed the same day nor rebooked.")]),
 ("d2p", "Conversion to purchase", "Patient journey", "d2p", [
  (0, "Completed with a prescription", "rx_completed", N, N, 0, "Completed consultations where the doctor wrote a prescription."),
  (0, "Purchased", "purchased", "rx_completed", 80, 0, "The patient bought the prescribed items, fully or partly."),
  (1, "Full purchase", "buy_full", "purchased", N, 0, "Bought everything prescribed."),
  (1, "Partial purchase", "buy_partial", "purchased", N, 0, "Bought only part of the prescription."),
  (0, "Not purchased", "not_purchased", "rx_completed", N, 1, "Bought nothing. The rows below give the recorded reason."),
  (1, "Wants to buy later", "nb_later", "not_purchased", N, 0, "Said they would buy later. Worth a call back."),
  (1, "Not interested", "nb_not_interested", "not_purchased", N, 0, "Did not want to buy."),
  (1, "Left the clinic", "nb_left", "not_purchased", N, 0, "Left before the PRM could close the purchase."),
  (1, "Other reasons", "nb_others", "not_purchased", N, 0, "Any other recorded reason."),
  (1, "Reason not filled", "nb_not_recorded", "not_purchased", 0, 1, "No reason recorded, so the loss cannot be explained.")]),
 ("e2b", "Follow-ups", "Patient journey", "e2b", [
  (0, "Follow-ups to book", "fu_due", N, N, 0, "Patients whose follow-up was due to be booked."),
  (0, "Follow-ups booked", "fu_booked", "fu_due", 90, 0, "Follow-ups that were booked."),
  (0, "Follow-up cards to give", "fu_card_due", N, N, 0, "Patients who should be given a follow-up card."),
  (1, "Given by PRM", "fu_card_prm", "fu_card_due", N, 0, "Cards given by the PRM."),
  (1, "Given by doctor", "fu_card_doctor", "fu_card_due", N, 0, "Cards given by the doctor."),
  (1, "Not given", "fu_card_not_given", "fu_card_due", 0, 1, "Patients who should have had a card but got none."),
  (0, "Same-day call tasks", "d0_scheduled", N, N, 0, "Follow-up calls due on the day of the visit."),
  (1, "Completed", "d0_completed", "d0_scheduled", 100, 0, "Same-day calls the PRM completed."),
  (1, "Connected", "d0_connected", "d0_completed", N, 0, "Completed calls the patient answered."),
  (1, "Connected and booked", "d0_booked", "d0_completed", N, 0, "Calls that ended with a follow-up booked.")]),
 ("fee", "Consultation fees", "Patient journey", N, [
  (0, "Fees to collect", "fees_due", N, N, 0, "Appointments where the patient owes a fee."),
  (0, "Fees not collected", "fees_not_collected", "fees_due", 0, 1, "Appointments where the fee was not collected.")]),
 ("rev", "Reviews", "Patient journey", "review", [
  (0, "Offline patients seen", "appt_completed", N, N, 0, "Patients seen in the clinic."),
  (0, "Asked for a review", "rev_asked", "appt_completed", 100, 0, "Patients the PRM asked."),
  (1, "Eligible", "rev_elig", "rev_asked", N, 0, "Asked patients who have not reviewed before."),
  (2, "Review given", "rev_given", "rev_elig", N, 0, "Eligible patients who posted a review."),
  (3, "On Google", "rev_google", "rev_given", N, 0, "Posted on the clinic's Google profile."),
  (3, "On other sites", "rev_other", "rev_given", N, 0, "Posted on another listing site."),
  (2, "Will give later", "rev_later", "rev_elig", N, 0, "Said they would review later."),
  (2, "Response not filled", "rev_nodisp", "rev_elig", 0, 1, "No response recorded by the PRM."),
  (1, "Already reviewed before", "rev_already", "rev_asked", N, 0, "Asked patients who had reviewed on an earlier visit."),
  (0, "Not asked", "rev_not_asked", "appt_completed", 0, 1, "Patients the PRM did not ask.")]),
 ("ful", "Order fulfilment", "Clinic operations", "sla", [
  (0, "Orders due", "ord_total", N, N, 0, "Test, medicine and quick-delivery orders due."),
  (1, "Tests", "ord_tests", "ord_total", N, 0, "Lab test orders."),
  (1, "Medicines", "ord_meds", "ord_total", N, 0, "Medicine orders."),
  (1, "Quick delivery", "ord_quick", "ord_total", N, 0, "Orders sent by same-day courier."),
  (0, "Fulfilled on time", "ord_in_sla", "ord_total", N, 0, "Fulfilled within the promised time."),
  (0, "Fulfilled late", "ord_late", "ord_total", N, 0, "Fulfilled after the promised time."),
  (0, "Pending", "ord_pending", "ord_total", N, 0, "Not fulfilled by the end of the day they were due."),
  (1, "Under 24 hours", "pend_0_24", "ord_pending", N, 0, "Waiting less than a day."),
  (1, "24 to 48 hours", "pend_24_48", "ord_pending", N, 0, "Waiting one to two days."),
  (1, "Over 48 hours", "pend_48p", "ord_pending", 0, 1, "Waiting more than two days.")]),
 ("aud", "Medicine audit", "Clinic operations", N, [
  (0, "Audit done", "audit_done", "audit_due", 100, 0, "Days the stock audit was done, out of the days it was due."),
  (0, "Mismatches found", "mismatch_count", N, N, 0, "Medicines whose count did not match the system."),
  (1, "Still open", "mismatch_open", "mismatch_count", 0, 1, "Mismatches not yet resolved."),
  (1, "Mismatch value (₹)", "mismatch_value", N, N, 0, "Value of the mismatched medicines.")]),
 ("cash", "Cash in hand", "Clinic operations", N, [
  (0, "Cash matched and deposited", "cash_matched", "cash_days", 100, 0, "Days the closing cash matched the system and was deposited."),
  (0, "Cash variance (₹)", "cash_variance", N, N, 1, "Difference between cash in hand and the system."),
  (0, "Deposits pending (days)", "deposit_pending", N, N, 1, "Days the cash has not been deposited.")]),
 ("task", "Task hygiene", "Clinic operations", "tasks", [
  (0, "Tasks due", "task_due", N, N, 0, "Tasks that fell due in the period."),
  (0, "Tasks closed", "task_closed", "task_due", N, 0, "Tasks the PRM closed."),
  (0, "Tasks overdue", "task_overdue", "task_due", 0, 1, "Past their due time and still open."),
  (0, "Reasons and responses not filled", "disp_not_filled", N, N, 1, "Purchase reasons and review responses left blank.")]),
 ("att", "Attendance", "Clinic operations", "attendance", [
  (0, "Working days", "att_working", N, N, 0, "Six days a week, with one weekly off."),
  (0, "Present", "att_present", "att_working", N, 0, "Working days the PRM came in."),
  (1, "On time", "att_on_time", "att_present", 100, 0, "Days present with an on-time start."),
  (1, "Late", "att_late", "att_present", 0, 1, "Days present with a late start."),
  (0, "Planned leave", "leave_planned", "att_working", N, 0, "Leave approved in advance. Not counted against attendance."),
  (0, "Unplanned leave", "leave_unplanned", "att_working", 0, 1, "Working days missed without approval in advance."),
  (0, "Weekly off", "att_weekly_off", N, N, 0, "The PRM's one day off a week.")]),
]
# key: (label, short, numerator, denominator, target, floor worth 0 points, score weight, unit lost, action)
KPIS = {
 "b2d": ("Book to done", "Book → done", "appt_completed", "appt_booked", 75, 50, 15, "visits", "Call every patient without a future slot and rebook them"),
 "connect": ("Reminder calls connected", "Reminder reach", "rem_connected", "rem_created", 65, 40, 0, "patients reached", "Call within the hour, then try once more in the evening"),
 "recovered": ("Doctor no-shows recovered", "Recovered", "dnj_recovered", "dnj_appts", 85, 50, 0, "appointments saved", "Join the call, or rebook the same day"),
 "d2p": ("Done to purchase", "Done → purchase", "purchased", "rx_completed", 80, 50, 15, "purchases", "Record a reason every time and call back those who will buy later"),
 "e2b": ("Follow-ups booked", "Follow-ups", "fu_booked", "fu_due", 90, 60, 10, "follow-ups", "Give every patient a card and make the same-day call"),
 "ask": ("Asked for a review", "Review ask", "rev_asked", "appt_completed", 100, 60, 10, "patients asked", "Ask every patient at checkout"),
 "review": ("Reviews given", "Reviews given", "rev_given", "rev_elig", 40, 10, 5, "reviews", "Check the link works and send it while the patient is still there"),
 "sla": ("Orders on time", "Orders on time", "ord_in_sla", "ord_total", 95, 75, 15, "orders on time", "Close the oldest orders first and log courier or lab issues"),
 "audit": ("Medicine audit done", "Med audit", "audit_done", "audit_due", 100, 70, 10, "audit days", "Audit daily and resolve every mismatch"),
 "cash": ("Cash matched", "Cash matched", "cash_matched", "cash_days", 100, 80, 10, "cash days", "Reconcile and deposit every day"),
 "tasks": ("Tasks closed", "Tasks closed", "task_closed", "task_due", 95, 70, 5, "tasks", "Clear overdue tasks before the stand-up"),
 "attendance": ("Attendance", "Attendance", "att_present", "att_expected", 100, 80, 5, "days", "Plan leave in advance"),
}
# Worked out from the raw daily counts, in this order.
DERIVED = {
 "resched_total": "resched_future + resched_nofuture", "noshow_total": "noshow_future + noshow_nofuture",
 "rem_not_connected": "rem_created - rem_connected", "dnj_recovered": "dnj_same_day + dnj_rebooked",
 "dnj_lost": "dnj_appts - dnj_recovered", "purchased": "buy_full + buy_partial",
 "not_purchased": "rx_completed - purchased", "fu_card_not_given": "fu_card_due - fu_card_prm - fu_card_doctor",
 "rev_not_asked": "appt_completed - rev_asked", "rev_elig": "rev_asked - rev_already",
 "rev_given": "rev_google + rev_other", "rev_nodisp": "rev_elig - rev_given - rev_later",
 "ord_total": "ord_tests + ord_meds + ord_quick", "ord_pending": "pend_0_24 + pend_24_48 + pend_48p",
 "ord_late": "ord_total - ord_in_sla - ord_pending", "disp_not_filled": "nb_not_recorded + rev_nodisp",
 "att_expected": "att_working - leave_planned",
}

if __name__ == "__main__":
    out = {
        "colour_rule": {"yellow_from": 0.9},
        "score_bands": {"green": 90, "yellow": 80},
        "low_volume_below": 20,
        "kpis": {k: dict(zip(["label", "short", "num", "den", "target", "floor", "weight", "unit", "action"], v)) for k, v in KPIS.items()},
        "derived": {k: [[("-" if t == "-" else "+"), f] for t, f in zip(["+"] + e.split()[1::2], e.split()[0::2])] for k, e in DERIVED.items()},
        "sections": [{"key": k, "title": t, "group": g, "rate": r,
                      "rows": [dict(zip(["indent", "label", "field", "of", "target", "leak", "meaning"], row)) for row in rows]}
                     for k, t, g, r, rows in SECTIONS]}
    assert sum(k["weight"] for k in out["kpis"].values()) == 100
    path = Path(__file__).resolve().parent.parent / "metrics.json"
    path.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    print("metrics.json:", len(SECTIONS), "sections,", sum(len(s[4]) for s in SECTIONS), "line items,", len(KPIS), "KPIs")
