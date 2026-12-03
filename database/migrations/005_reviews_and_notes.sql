-- Doctor reviews of readings, and doctor advice to patients.

-- A reading is "reviewed" once its doctor has looked at it.
ALTER TABLE readings
  ADD COLUMN reviewed_at TIMESTAMPTZ,
  ADD COLUMN reviewed_by INT REFERENCES doctors(user_id) ON DELETE SET NULL,
  ADD CONSTRAINT readings_review_pair CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL));

-- Fast lookup of readings that still need a doctor's attention.
CREATE INDEX readings_unreviewed_idx ON readings (patient_id, measured_at DESC) WHERE reviewed_at IS NULL;

-- Advice a doctor sends to a patient, optionally about one reading.
CREATE TABLE doctor_notes (
  id BIGSERIAL PRIMARY KEY,
  patient_id INT NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE,
  doctor_id INT NOT NULL REFERENCES doctors(user_id) ON DELETE CASCADE,
  reading_id BIGINT REFERENCES readings(id) ON DELETE SET NULL,
  message TEXT NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ
);

CREATE INDEX doctor_notes_patient_idx ON doctor_notes (patient_id, created_at DESC);
