-- Retain past assignments for audit without reopening access to closed cases.
ALTER TABLE case_recipients ADD COLUMN withdrawn boolean NOT NULL DEFAULT false;
ALTER VIEW active_case_contacts RENAME TO enrolled_case_contacts;
CREATE VIEW active_case_contacts AS
 SELECT a.* FROM enrolled_case_contacts a JOIN case_recipients r ON r.id=a.recipient_id
 WHERE NOT r.withdrawn;

ALTER TABLE emergency_cases ADD COLUMN waiting_since timestamptz;
UPDATE emergency_cases SET waiting_since=created_at WHERE status='pending';
ALTER TABLE emergency_cases ALTER COLUMN waiting_since SET DEFAULT now();

CREATE TABLE response_history (
 id bigserial PRIMARY KEY,
 case_id bigint NOT NULL REFERENCES emergency_cases(id) ON DELETE CASCADE,
 happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 description text NOT NULL
);
CREATE INDEX response_history_case ON response_history(case_id,id);
INSERT INTO response_history(case_id,happened_at,description)
 SELECT id,created_at,'Case opened' FROM emergency_cases;
INSERT INTO response_history(case_id,happened_at,description)
 SELECT c.id,c.accepted_at,h.name || ' accepted' FROM emergency_cases c JOIN hospitals h ON h.id=c.responding_hospital_id;
INSERT INTO response_history(case_id,happened_at,description)
 SELECT id,resolved_at,'Case resolved' FROM emergency_cases WHERE resolved_at IS NOT NULL;

CREATE FUNCTION log_response() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE label text;
BEGIN
 IF NEW.status=OLD.status THEN RETURN NEW;
 ELSIF NEW.status='pending' THEN
   NEW.waiting_since:=clock_timestamp();
   SELECT name || ' released the case for reassignment' INTO label FROM hospitals WHERE id=OLD.responding_hospital_id;
 ELSE
   SELECT name || ' ' || NEW.status INTO label FROM hospitals WHERE id=NEW.responding_hospital_id;
 END IF;
 NEW.revision:=OLD.revision+1;
   INSERT INTO response_history(case_id,description) VALUES(NEW.id,label);
 RETURN NEW;
END;
$$;
CREATE TRIGGER response_changed BEFORE UPDATE OF status ON emergency_cases
 FOR EACH ROW EXECUTE FUNCTION log_response();

-- Reject buttons from an older assignment, even after release and reassignment.
ALTER TABLE emergency_cases ADD COLUMN revision bigint NOT NULL DEFAULT 1;
CREATE FUNCTION bump_response() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE emergency_cases SET revision=revision+1 WHERE id=NEW.case_id;
 RETURN NEW;
END;
$$;
CREATE TRIGGER new_event_revision AFTER INSERT ON emergency_events FOR EACH ROW EXECUTE FUNCTION bump_response();

INSERT INTO response_history(case_id,happened_at,description)
 SELECT case_id,acknowledged_at,'Caregiver acknowledged' FROM case_recipients
 WHERE caregiver_id IS NOT NULL AND acknowledged_at IS NOT NULL;
CREATE FUNCTION record_ack() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO response_history(case_id,happened_at,description)
 VALUES(NEW.case_id,NEW.acknowledged_at,'Caregiver acknowledged');
 RETURN NEW;
END;
$$;
CREATE TRIGGER caregiver_seen AFTER UPDATE OF acknowledged_at ON case_recipients
 FOR EACH ROW WHEN (NEW.caregiver_id IS NOT NULL AND NEW.acknowledged_at IS NOT NULL
 AND OLD.acknowledged_at IS DISTINCT FROM NEW.acknowledged_at) EXECUTE FUNCTION record_ack();
