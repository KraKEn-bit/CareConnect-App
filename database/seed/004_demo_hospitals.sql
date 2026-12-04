BEGIN;
INSERT INTO hospitals(code,name) VALUES
    ('A','Demo Hospital A'), ('B','Demo Hospital B'), ('C','Demo Hospital C')
ON CONFLICT (code) DO NOTHING;

INSERT INTO users(name,email,password_hash,role)
SELECT 'Monitoring staff ' || n, 'staff' || n || '@demo.com',
       crypt('demo123',gen_salt('bf')), 'hospital_staff'
FROM generate_series(1,6) AS n
ON CONFLICT (email) DO NOTHING;

INSERT INTO users(name,email,password_hash,role)
SELECT 'Caregiver ' || n, 'caregiver' || n || '@demo.com',
       crypt('demo123',gen_salt('bf')), 'caregiver'
FROM generate_series(1,4) AS n
ON CONFLICT (email) DO NOTHING;

INSERT INTO hospital_members(hospital_id,user_id,staff_role)
SELECT h.id,u.id,s.staff_role
FROM (VALUES ('A',1,'monitor'),('A',2,'supervisor'),
             ('B',3,'monitor'),('B',4,'supervisor'),
             ('C',5,'monitor'),('C',6,'supervisor')) AS s(code,n,staff_role)
JOIN hospitals h ON h.code = s.code
JOIN users u ON u.email = 'staff' || s.n || '@demo.com' AND u.role = 'hospital_staff'
ON CONFLICT DO NOTHING;

INSERT INTO patient_hospitals(patient_id,hospital_id,status,is_primary)
SELECT p.user_id,h.id,'active',e.is_primary
FROM (VALUES ('patient','A',true),('patient','B',false),('patient2','B',true),
             ('patient3','A',true),('patient4','A',true),('patient5','B',true),
             ('patient6','B',true),('patient7','C',true),('patient8','C',true))
     AS e(account,code,is_primary)
JOIN users u ON u.email = e.account || '@demo.com'
JOIN patients p ON p.user_id = u.id
JOIN hospitals h ON h.code = e.code
ON CONFLICT DO NOTHING;

INSERT INTO patient_caregivers(patient_id,caregiver_id,relationship,status)
SELECT p.user_id,c.id,e.relationship,'active'
FROM (VALUES ('patient',1,'Spouse'),('patient',2,'Son'),
             ('patient2',3,'Sister'),('patient3',4,'Brother')) AS e(account,n,relationship)
JOIN users u ON u.email = e.account || '@demo.com'
JOIN patients p ON p.user_id = u.id
JOIN users c ON c.email = 'caregiver' || e.n || '@demo.com' AND c.role = 'caregiver'
ON CONFLICT DO NOTHING;
COMMIT;
