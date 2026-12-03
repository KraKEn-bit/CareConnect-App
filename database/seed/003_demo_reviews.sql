-- Synthetic review history: the doctor has already looked at everything older than 3 days,
-- so the inbox shows only the recent readings that still need attention.
UPDATE readings r
SET reviewed_at = r.measured_at + interval '6 hours',
    reviewed_by = ca.doctor_id
FROM care_assignments ca
WHERE ca.patient_id = r.patient_id
  AND r.is_synthetic
  AND r.reviewed_at IS NULL
  AND r.measured_at < now() - interval '3 days';

-- One earlier piece of advice for Farida, so the advice thread is not empty in the demo.
INSERT INTO doctor_notes (patient_id, doctor_id, message, created_at, read_at)
SELECT p.id, d.id,
       'Your oxygen is slightly low. Please measure twice a day this week, sitting down and resting for 5 minutes first.',
       now() - interval '4 days', now() - interval '4 days'
FROM users p, users d
WHERE p.email = 'patient2@demo.com' AND d.email = 'doctor@demo.com'
  AND NOT EXISTS (SELECT 1 FROM doctor_notes n WHERE n.patient_id = p.id);
