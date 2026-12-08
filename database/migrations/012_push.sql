CREATE TABLE push_devices (
 id bigserial PRIMARY KEY, user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('hospital_staff','caregiver')),
 endpoint text UNIQUE NOT NULL, keys jsonb NOT NULL, enrolled timestamptz DEFAULT clock_timestamp()
);
CREATE INDEX push_recent ON emergency_events(created_at);
CREATE TABLE push_jobs (
 event_id bigint REFERENCES emergency_events(id) ON DELETE CASCADE,
 device_id bigint REFERENCES push_devices(id) ON UPDATE CASCADE ON DELETE CASCADE,
 attempts int NOT NULL DEFAULT 0, due timestamptz DEFAULT now(), state text DEFAULT 'waiting',
 PRIMARY KEY(event_id,device_id)
);
-- Evaluate authorization again on every retry. Acknowledged contacts need no reminder.
CREATE VIEW push_targets AS
 SELECT DISTINCT e.id AS event_id,d.id AS device_id
 FROM emergency_events e JOIN emergency_cases c ON c.id=e.case_id
 JOIN active_case_contacts a ON a.case_id=c.id
 JOIN push_devices d ON (d.role='caregiver' AND d.user_id=a.caregiver_id AND a.acknowledged_at IS NULL)
 OR (d.role='hospital_staff' AND (c.responding_hospital_id IS NULL OR c.responding_hospital_id=a.hospital_id)
 AND EXISTS(SELECT FROM hospital_members m WHERE m.active AND m.user_id=d.user_id AND m.hospital_id=a.hospital_id))
 WHERE c.status<>'resolved' AND e.created_at>=d.enrolled AND e.created_at>now()-interval '5 minutes';
