# Reviewing emergency response

Run these in psql with an authorized review account. Keep identifiable exports private.

    SELECT * FROM incident_review ORDER BY case_id,at;
    SELECT * FROM incident_metrics ORDER BY created_at DESC;
    SELECT hospital,actor,kind,count(*) FROM incident_log GROUP BY hospital,actor,kind ORDER BY hospital,actor;
    SELECT actor,count(*) AS acknowledgements FROM incident_log WHERE kind='seen' GROUP BY actor;

New structured logging begins at migration 014. Earlier events remain in emergency_events and response_history. Missing timings are unknown. First contact acknowledgement means the first linked contact to press Seen. It does not establish assistance. Case timings span handoffs. Use assignment-level records before attributing delays to a specific hospital.

After acceptance, five minutes without a recorded milestone since acceptance, the latest alert or the last milestone flags the case. This is a demonstration setting. One reminder per assignment goes to eligible subscribed participants including enrolled hospital supervisors. The visible warning can recur. No automatic reassignment. A supervisor should contact the team, confirm assistance and coordinate release before another hospital claims responsibility. Messages and status entries are self-reported. This is an operational history, not a tamper-proof audit trail. Restrict database access and define retention before real deployment.

For isolated checks run the scripts check-rooms.cjs and check-followup.cjs from server/scripts with server as working directory and @electric-sql/pglite installed for testing. Use synthetic data for demonstrations.
