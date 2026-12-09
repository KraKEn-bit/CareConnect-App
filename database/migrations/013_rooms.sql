-- Each emergency_cases row is already a unique room with a lifecycle.
CREATE TABLE room_messages(
 id bigserial PRIMARY KEY, case_id bigint NOT NULL REFERENCES emergency_cases ON DELETE CASCADE,
 author int NOT NULL REFERENCES users, display_name text NOT NULL, role text NOT NULL,
 body text NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 1000),
 sent_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX room_thread ON room_messages(case_id,id);
