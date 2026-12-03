CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('patient', 'doctor', 'caregiver', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE patients (
    user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    date_of_birth DATE,
    sex TEXT CHECK (sex IN ('male', 'female', 'other')),
    phone TEXT,
    emergency_contact TEXT
);

CREATE TABLE doctors (
    user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    specialty TEXT,
    phone TEXT
);

CREATE TABLE care_assignments (
    doctor_id INT REFERENCES doctors(user_id) ON DELETE CASCADE,
    patient_id INT REFERENCES patients(user_id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (doctor_id, patient_id)
);
