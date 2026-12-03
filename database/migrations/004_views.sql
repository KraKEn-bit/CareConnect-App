CREATE VIEW latest_readings AS
SELECT DISTINCT ON (patient_id) *
FROM readings
WHERE type = 'spo2'
ORDER BY patient_id, measured_at DESC;
