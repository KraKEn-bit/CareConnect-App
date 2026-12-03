CREATE TABLE readings (
    id BIGSERIAL PRIMARY KEY,
    patient_id INT NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('spo2', 'bp', 'glucose', 'temperature')),
    spo2 SMALLINT CHECK (spo2 BETWEEN 50 AND 100),
    pulse SMALLINT CHECK (pulse BETWEEN 20 AND 250),
    systolic SMALLINT,
    diastolic SMALLINT,
    glucose_mgdl NUMERIC(5,1),
    temperature_c NUMERIC(4,1),
    measured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    source TEXT NOT NULL CHECK (source IN ('manual', 'photo', 'voice', 'bluetooth', 'health_connect')),
    is_synthetic BOOLEAN NOT NULL DEFAULT false,
    CHECK (type <> 'spo2' OR spo2 IS NOT NULL),
    UNIQUE (patient_id, type, measured_at)
);

CREATE INDEX readings_patient_time_idx ON readings (patient_id, measured_at DESC);
