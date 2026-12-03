# Data model (milestone 1)

Member 1 creates these tables exactly; Member 2 writes queries against them.

```
users            one row per login (patient, doctor, caregiver, admin)
patients         extra details for users with role = patient
doctors          extra details for users with role = doctor
care_assignments which doctor looks after which patient
readings         every health reading, from any source
```

## users
| column | type | notes |
|---|---|---|
| id | SERIAL PRIMARY KEY | |
| name | TEXT NOT NULL | |
| email | TEXT NOT NULL UNIQUE | stored lowercase |
| password_hash | TEXT NOT NULL | bcrypt hash |
| role | TEXT NOT NULL | CHECK in ('patient','doctor','caregiver','admin') |
| created_at | TIMESTAMPTZ NOT NULL DEFAULT now() | |

## patients
| column | type | notes |
|---|---|---|
| user_id | INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE | |
| date_of_birth | DATE | |
| sex | TEXT | CHECK in ('male','female','other') |
| phone | TEXT | |
| emergency_contact | TEXT | |

## doctors
| column | type | notes |
|---|---|---|
| user_id | INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE | |
| specialty | TEXT | |
| phone | TEXT | |

## care_assignments
| column | type | notes |
|---|---|---|
| doctor_id | INT REFERENCES doctors(user_id) ON DELETE CASCADE | |
| patient_id | INT REFERENCES patients(user_id) ON DELETE CASCADE | |
| assigned_at | TIMESTAMPTZ NOT NULL DEFAULT now() | |
| | PRIMARY KEY (doctor_id, patient_id) | |

## readings
| column | type | notes |
|---|---|---|
| id | BIGSERIAL PRIMARY KEY | |
| patient_id | INT NOT NULL REFERENCES patients(user_id) ON DELETE CASCADE | |
| type | TEXT NOT NULL | CHECK in ('spo2','bp','glucose','temperature') |
| spo2 | SMALLINT | CHECK 50–100 |
| pulse | SMALLINT | CHECK 20–250 |
| systolic | SMALLINT | for later |
| diastolic | SMALLINT | for later |
| glucose_mgdl | NUMERIC(5,1) | for later |
| temperature_c | NUMERIC(4,1) | for later |
| measured_at | TIMESTAMPTZ NOT NULL DEFAULT now() | when the patient measured |
| received_at | TIMESTAMPTZ NOT NULL DEFAULT now() | when the server got it |
| source | TEXT NOT NULL | CHECK in ('manual','photo','voice','bluetooth','health_connect') |
| is_synthetic | BOOLEAN NOT NULL DEFAULT false | true for generated demo data |
| | UNIQUE (patient_id, type, measured_at) | blocks the same reading twice |

Index: `CREATE INDEX ON readings (patient_id, measured_at DESC);`

## Added in migration 005: reviews and advice
`readings.reviewed_at TIMESTAMPTZ`, `readings.reviewed_by INT REFERENCES doctors(user_id)` (both set or both null).

### doctor_notes
| column | type | notes |
|---|---|---|
| id | BIGSERIAL PRIMARY KEY | |
| patient_id | INT NOT NULL REFERENCES patients(user_id) | |
| doctor_id | INT NOT NULL REFERENCES doctors(user_id) | |
| reading_id | BIGINT REFERENCES readings(id) | optional: advice about one reading |
| message | TEXT NOT NULL | 1–1000 characters |
| created_at | TIMESTAMPTZ NOT NULL DEFAULT now() | |
| read_at | TIMESTAMPTZ | when the patient opened it |
