-- Synthetic accounts only. Phone numbers deliberately use a fictional prefix.
BEGIN;

CREATE TEMP TABLE demo_patients (
    email TEXT, name TEXT, dob DATE, sex TEXT, phone TEXT, contact TEXT, doctor_email TEXT
) ON COMMIT DROP;

INSERT INTO demo_patients VALUES
    ('patient@demo.com', 'Rahim Uddin', '1964-01-15', 'male', '01000000000', '01000000100', 'doctor@demo.com'),
    ('patient2@demo.com', 'Farida Begum', '1966-02-15', 'female', '01000000001', '01000000101', 'doctor@demo.com'),
    ('patient3@demo.com', 'Karim Ahmed', '1968-03-15', 'male', '01000000002', '01000000102', 'doctor@demo.com'),
    ('patient4@demo.com', 'Nusrat Jahan', '1970-04-15', 'female', '01000000003', '01000000103', 'doctor@demo.com'),
    ('patient5@demo.com', 'Hasan Ali', '1972-05-15', 'male', '01000000004', '01000000104', 'doctor@demo.com'),
    ('patient6@demo.com', 'Shirin Akter', '1974-06-15', 'female', '01000000005', '01000000105', 'doctor@demo.com'),
    ('patient7@demo.com', 'Jamal Hossain', '1976-07-15', 'male', '01000000006', '01000000106', 'doctor2@demo.com'),
    ('patient8@demo.com', 'Rokeya Khatun', '1978-08-15', 'female', '01000000007', '01000000107', 'doctor2@demo.com');

INSERT INTO users (name, email, password_hash, role)
SELECT name, email, crypt('demo123', gen_salt('bf')), role
FROM (
    SELECT name, email, 'patient' AS role FROM demo_patients
    UNION ALL SELECT 'Dr. Hasan', 'doctor@demo.com', 'doctor'
    UNION ALL SELECT 'Dr. Ayesha Rahman', 'doctor2@demo.com', 'doctor'
) AS accounts
ON CONFLICT (email) DO NOTHING;

INSERT INTO doctors (user_id, specialty, phone)
SELECT u.id, d.specialty, d.phone
FROM (VALUES
    ('doctor@demo.com', 'Internal Medicine', '01000000200'),
    ('doctor2@demo.com', 'Cardiology', '01000000201')
) AS d(email, specialty, phone)
JOIN users u ON u.email = d.email AND u.role = 'doctor'
ON CONFLICT DO NOTHING;

INSERT INTO patients (user_id, date_of_birth, sex, phone, emergency_contact)
SELECT u.id, p.dob, p.sex, p.phone, p.contact
FROM demo_patients p
JOIN users u ON u.email = p.email AND u.role = 'patient'
ON CONFLICT DO NOTHING;

INSERT INTO care_assignments (doctor_id, patient_id)
SELECT doctor.id, patient.id
FROM demo_patients p
JOIN users doctor ON doctor.email = p.doctor_email AND doctor.role = 'doctor'
JOIN users patient ON patient.email = p.email AND patient.role = 'patient'
ON CONFLICT DO NOTHING;

COMMIT;
