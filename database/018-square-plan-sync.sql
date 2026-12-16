-- Only the directory worker writes here. A payment or signature never waits
-- for a note update and no existing customer is imported by this migration.
CREATE TABLE IF NOT EXISTS samson_square_plan_sync (
 signup_id text PRIMARY KEY REFERENCES samson_square_customer_sync(signup_id),
 enrollment_id text NOT NULL REFERENCES samson_plan_enrollments(id),
 stage text NOT NULL CHECK(stage IN ('approved','signed','processing','active','setup_review')),
 status text NOT NULL CHECK(status IN ('syncing','queued','synced','review_required')),
 attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 10),
 next_at timestamptz NOT NULL,
 synced_at timestamptz
);
