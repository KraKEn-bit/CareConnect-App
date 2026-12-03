-- Use account creation as a stable anchor so later seed runs reuse the same slots.
-- Start with the previous full day in Dhaka. Each day has an 08:00 and 20:00 reading.
WITH slots AS (
    SELECT u.id AS patient_id, u.email, days_ago, hour_of_day,
           (((u.created_at AT TIME ZONE 'Asia/Dhaka')::date - days_ago)
             + make_time(hour_of_day, 0, 0)) AT TIME ZONE 'Asia/Dhaka' AS measured_at
    FROM users u
    JOIN patients p ON p.user_id = u.id
    CROSS JOIN generate_series(1, 30) AS days(days_ago)
    CROSS JOIN (VALUES (8), (20)) AS hours(hour_of_day)
    WHERE u.email ~ '^patient[2-8]?@demo[.]com$'
)
INSERT INTO readings (patient_id, type, spo2, pulse, measured_at, received_at, source, is_synthetic)
SELECT patient_id, 'spo2',
       CASE
           WHEN email = 'patient@demo.com' AND days_ago <= 5 THEN 87 + 2 * days_ago
           WHEN email = 'patient2@demo.com' AND days_ago <= 5 THEN 92 + days_ago % 3
           ELSE 96 + (patient_id + days_ago + hour_of_day) % 5
       END,
       70 + (patient_id + days_ago + hour_of_day) % 17,
       measured_at, measured_at + interval '1 minute',
       CASE WHEN hour_of_day = 8 THEN 'manual' ELSE 'photo' END,
       true
FROM slots
ON CONFLICT (patient_id, type, measured_at) DO NOTHING;
