ALTER TABLE push_devices DROP CONSTRAINT push_devices_role_check;
ALTER TABLE push_devices ADD CHECK(role IN ('patient','hospital_staff','caregiver'));
CREATE TABLE incident_log(
 id bigserial PRIMARY KEY,case_id bigint REFERENCES emergency_cases ON DELETE CASCADE,
 at timestamptz DEFAULT clock_timestamp(),kind text NOT NULL,actor int,hospital int,
 assignment bigint,detail text NOT NULL
);
CREATE INDEX incident_order ON incident_log(case_id,at);
CREATE UNIQUE INDEX reminder_once ON incident_log(case_id,assignment) WHERE kind='overdue';
CREATE FUNCTION audit_case_action() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='room_messages' THEN
 INSERT INTO incident_log(case_id,kind,actor,detail) VALUES(NEW.case_id,'message',NEW.author,'Message');
 ELSIF TG_TABLE_NAME='case_recipients' THEN
 INSERT INTO incident_log(case_id,kind,actor,detail) VALUES(NEW.case_id,'seen',NEW.caregiver_id,'Trusted contact acknowledged');
 ELSE
 INSERT INTO incident_log(case_id,kind,actor,hospital,assignment,detail)
 VALUES(NEW.id,NEW.status,coalesce(nullif(current_setting('cc.actor',true),'')::int,NEW.resolved_by,NEW.accepted_by),coalesce(NEW.responding_hospital_id,OLD.responding_hospital_id),NEW.revision,NEW.status);
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER log_chat AFTER INSERT ON room_messages FOR EACH ROW EXECUTE FUNCTION audit_case_action();
CREATE TRIGGER log_seen AFTER UPDATE OF acknowledged_at ON case_recipients FOR EACH ROW WHEN(NEW.acknowledged_at IS NOT NULL AND OLD.acknowledged_at IS DISTINCT FROM NEW.acknowledged_at) EXECUTE FUNCTION audit_case_action();
CREATE TRIGGER log_case AFTER UPDATE OF status ON emergency_cases FOR EACH ROW WHEN(NEW.status<>OLD.status) EXECUTE FUNCTION audit_case_action();
CREATE VIEW followup_due AS SELECT c.id,c.revision,c.responding_hospital_id,
 now()>coalesce((SELECT max(l.at) FROM incident_log l WHERE l.case_id=c.id AND l.assignment=c.revision AND l.kind='progress'),greatest(c.accepted_at,e.latest))+interval '5 minutes' AS overdue
 FROM emergency_cases c CROSS JOIN LATERAL(SELECT max(created_at) latest FROM emergency_events WHERE case_id=c.id)e WHERE c.status='accepted';
CREATE TABLE room_jobs(event_id bigint REFERENCES incident_log ON DELETE CASCADE,device_id bigint REFERENCES push_devices ON UPDATE CASCADE ON DELETE CASCADE,attempts int DEFAULT 0,due timestamptz DEFAULT now(),state text DEFAULT 'waiting',PRIMARY KEY(event_id,device_id));
CREATE VIEW room_targets AS SELECT l.id event_id,d.id device_id FROM incident_log l JOIN emergency_cases c ON c.id=l.case_id
 JOIN push_devices d ON d.enrolled<=l.at AND d.user_id IS DISTINCT FROM l.actor
 WHERE c.status<>'resolved' AND l.at>now()-interval '5 minutes' AND
 (l.kind='message' OR (l.kind='overdue' AND EXISTS(SELECT FROM followup_due f WHERE f.id=c.id AND f.revision=l.assignment AND f.overdue)))
 AND ((d.role='patient' AND d.user_id=c.patient_id) OR EXISTS(SELECT FROM active_case_contacts a WHERE a.case_id=c.id AND
 ((d.role='caregiver' AND a.caregiver_id=d.user_id) OR (d.role='hospital_staff' AND a.hospital_id=c.responding_hospital_id AND EXISTS(SELECT FROM hospital_members m WHERE m.active AND m.hospital_id=a.hospital_id AND m.user_id=d.user_id)))));
CREATE VIEW incident_review AS
 SELECT case_id,at,kind,actor,hospital,detail FROM incident_log
 UNION ALL SELECT case_id,created_at,CASE WHEN reading_id IS NULL THEN 'sos' ELSE 'reading' END,patient_id,NULL,'Alert registered' FROM emergency_events;
CREATE VIEW incident_metrics AS
SELECT c.id case_id,c.created_at,c.resolved_at,c.status,c.responding_hospital_id,
 min(l.at) FILTER(WHERE kind='accepted')-c.created_at AS first_accept_delay,
 min(l.at) FILTER(WHERE kind='seen')-c.created_at AS first_contact_ack_delay,
 min(l.at) FILTER(WHERE kind='progress')-c.created_at AS first_progress_delay,
 count(*) FILTER(WHERE kind='overdue') AS overdue_count,
 c.resolved_at-c.created_at AS resolution_time
FROM emergency_cases c LEFT JOIN incident_log l ON l.case_id=c.id GROUP BY c.id;
