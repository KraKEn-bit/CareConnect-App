CREATE TABLE patient_hospitals (
    patient_id INT REFERENCES patients(user_id),
    hospital_id INT REFERENCES hospitals(id),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','revoked')),
    is_primary BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (patient_id,hospital_id)
);

CREATE UNIQUE INDEX one_active_primary ON patient_hospitals(patient_id)
WHERE is_primary AND status = 'active';

CREATE TABLE patient_caregivers (
    patient_id INT REFERENCES patients(user_id),
    caregiver_id INT REFERENCES users(id),
    relationship TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','revoked')),
    PRIMARY KEY (patient_id,caregiver_id),
    CHECK (patient_id <> caregiver_id)
);
