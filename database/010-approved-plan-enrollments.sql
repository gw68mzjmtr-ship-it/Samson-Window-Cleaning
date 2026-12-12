-- New enrollments are independent of the older appointment-based checkout.
CREATE TABLE IF NOT EXISTS samson_plan_enrollments (
 id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{48}$'),
 signup_id text NOT NULL REFERENCES samson_storefront_signups(id),
 plan_hash text NOT NULL CHECK (plan_hash ~ '^[a-f0-9]{64}$'),
 status text NOT NULL CHECK (status IN ('approved','signed','processing','active','setup_review','superseded')),
 record jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (record->>'id'=id),
 CHECK (record->>'signupId'=signup_id),
 CHECK (record->>'planHash'=plan_hash),
 CHECK (record->>'status'=status)
);
CREATE UNIQUE INDEX IF NOT EXISTS samson_plan_enrollments_current ON samson_plan_enrollments(signup_id) WHERE status<>'superseded';
CREATE INDEX IF NOT EXISTS samson_plan_enrollments_recovery ON samson_plan_enrollments(updated_at) WHERE status IN ('processing','setup_review');
CREATE UNIQUE INDEX IF NOT EXISTS samson_plan_enrollments_payment ON samson_plan_enrollments((record->>'paymentReference'));
