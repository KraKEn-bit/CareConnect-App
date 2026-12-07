ALTER TABLE emergency_cases ADD COLUMN sos_location jsonb;
CREATE FUNCTION clear_resolved_location() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='resolved' THEN NEW.sos_location := NULL; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER clear_resolved_location BEFORE UPDATE ON emergency_cases
FOR EACH ROW EXECUTE FUNCTION clear_resolved_location();
