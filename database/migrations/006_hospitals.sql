-- Hospital permissions are scoped to an active membership.
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
    CHECK (role IN ('patient','doctor','caregiver','admin','hospital_staff'));

CREATE TABLE hospitals (
    id SERIAL PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE hospital_members (
    hospital_id INT REFERENCES hospitals(id),
    user_id INT REFERENCES users(id),
    staff_role TEXT NOT NULL CHECK (staff_role IN ('monitor','supervisor')),
    active BOOLEAN NOT NULL DEFAULT true,
    PRIMARY KEY (hospital_id, user_id)
);
