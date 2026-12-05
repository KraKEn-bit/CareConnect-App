ALTER TABLE emergency_cases ADD COLUMN resolved_at timestamptz,
 ADD COLUMN resolved_by int REFERENCES users(id);

CREATE TABLE emergency_events (
 id bigserial PRIMARY KEY,
 case_id bigint NOT NULL REFERENCES emergency_cases(id) ON DELETE CASCADE,
 patient_id int NOT NULL REFERENCES patients(user_id),
 request_key text NOT NULL,
 reading_id bigint REFERENCES readings(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(patient_id,request_key)
);
CREATE INDEX emergency_events_case ON emergency_events(case_id,id DESC);
INSERT INTO emergency_events(case_id,patient_id,request_key,reading_id,created_at)
 SELECT id,patient_id,request_key,reading_id,created_at FROM emergency_cases;

-- Both visibility and actions use current permissions and the original routing list.
CREATE VIEW active_case_contacts AS
 SELECT c.id AS case_id,r.id AS recipient_id,r.hospital_id,h.name AS hospital,
        r.caregiver_id,r.acknowledged_at
 FROM emergency_cases c JOIN case_recipients r ON r.case_id=c.id
 LEFT JOIN hospitals h ON h.id=r.hospital_id
 WHERE (h.active AND EXISTS (SELECT FROM patient_hospitals p WHERE p.patient_id=c.patient_id
       AND p.hospital_id=h.id AND p.status='active'))
 OR EXISTS (SELECT FROM patient_caregivers p WHERE p.patient_id=c.patient_id
       AND p.caregiver_id=r.caregiver_id AND p.status='active');
