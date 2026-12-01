-- Setup (done). pgcrypto gives crypt()/gen_salt() so seed files can create bcrypt password hashes.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
