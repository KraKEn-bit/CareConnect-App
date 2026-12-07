CREATE TABLE emergency_cases (
    id BIGSERIAL PRIMARY KEY,
    patient_id INT NOT NULL REFERENCES patients(user_id),
    trigger_type TEXT NOT NULL CHECK (trigger_type IN ('sos','reading')),
    request_key TEXT NOT NULL CHECK (length(trim(request_key)) > 0),
    reading_id BIGINT UNIQUE REFERENCES readings(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','resolved')),
    responding_hospital_id INT,
    accepted_by INT,
    accepted_at TIMESTAMPTZ,
    UNIQUE (patient_id,request_key),
    FOREIGN KEY (responding_hospital_id,accepted_by)
        REFERENCES hospital_members(hospital_id,user_id),
    CHECK ((trigger_type = 'reading') = (reading_id IS NOT NULL)),
    CHECK ((status = 'pending' AND responding_hospital_id IS NULL AND accepted_by IS NULL AND accepted_at IS NULL)
        OR (status <> 'pending' AND responding_hospital_id IS NOT NULL AND accepted_by IS NOT NULL AND accepted_at IS NOT NULL))
);

-- One routing record per intended recipient. Delivery is a separate operation.
CREATE TABLE case_recipients (
    id BIGSERIAL PRIMARY KEY,
    case_id BIGINT NOT NULL REFERENCES emergency_cases(id),
    hospital_id INT REFERENCES hospitals(id),
    caregiver_id INT REFERENCES users(id),
    acknowledged_at TIMESTAMPTZ,
    CHECK (num_nonnulls(hospital_id,caregiver_id) = 1),
    UNIQUE (case_id,hospital_id),
    UNIQUE (case_id,caregiver_id)
);

ALTER TABLE emergency_cases ADD FOREIGN KEY (id,responding_hospital_id)
    REFERENCES case_recipients(case_id,hospital_id);

CREATE FUNCTION route_emergency_case() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.reading_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM readings WHERE id = NEW.reading_id AND patient_id = NEW.patient_id
    ) THEN
        RAISE EXCEPTION 'Reading does not belong to this patient';
    END IF;

    INSERT INTO case_recipients(case_id,hospital_id)
    SELECT NEW.id, h.id FROM patient_hospitals ph
    JOIN hospitals h ON h.id = ph.hospital_id
    WHERE ph.patient_id = NEW.patient_id AND ph.status = 'active' AND h.active;

    INSERT INTO case_recipients(case_id,caregiver_id)
    SELECT NEW.id, u.id FROM patient_caregivers pc
    JOIN users u ON u.id = pc.caregiver_id
    WHERE pc.patient_id = NEW.patient_id AND pc.status = 'active' AND u.role = 'caregiver';
    RETURN NEW;
END;
$$;

CREATE TRIGGER route_new_case AFTER INSERT ON emergency_cases
FOR EACH ROW EXECUTE FUNCTION route_emergency_case();

-- The API must take the staff ID from the authenticated user.
-- Concurrent claims compete for one row. Only the winner returns a case.
CREATE FUNCTION claim_emergency_case(p_case BIGINT, p_hospital INT, p_staff INT)
RETURNS SETOF emergency_cases LANGUAGE sql AS $$
    UPDATE emergency_cases c
    SET status = 'accepted', responding_hospital_id = p_hospital,
        accepted_by = p_staff, accepted_at = now()
    WHERE c.id = p_case AND c.status = 'pending'
      AND EXISTS (
          SELECT 1 FROM case_recipients r
          JOIN hospitals h ON h.id = r.hospital_id
          JOIN hospital_members m ON m.hospital_id = h.id
          JOIN patient_hospitals ph ON ph.hospital_id = h.id AND ph.patient_id = c.patient_id
          WHERE r.case_id = c.id AND h.id = p_hospital AND m.user_id = p_staff
            AND h.active AND m.active AND ph.status = 'active'
      )
    RETURNING c.*;
$$;
