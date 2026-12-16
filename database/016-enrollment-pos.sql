-- Additive, opt-in in-person initial-payment reconciliation. No billing writes.
CREATE TABLE IF NOT EXISTS samson_enrollment_pos_attempts (
  id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{48}$'),
  enrollment_id text NOT NULL UNIQUE REFERENCES samson_plan_enrollments(id),
  account_key text NOT NULL,
  state_hash text NOT NULL CHECK (state_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('issued','review','verified')),
  callback_order_id text CHECK (callback_order_id ~ '^[-A-Za-z0-9_:]{1,192}$'),
  consumed_at timestamptz,
  callback_order_history jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(callback_order_history)='array' AND jsonb_array_length(callback_order_history)<=16),
  competing_proofs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(competing_proofs)='array' AND jsonb_array_length(competing_proofs)<=4),
  record jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Safe when this additive migration is applied again to an earlier draft.
ALTER TABLE samson_enrollment_pos_attempts ADD COLUMN IF NOT EXISTS callback_order_id text;
ALTER TABLE samson_enrollment_pos_attempts ADD COLUMN IF NOT EXISTS consumed_at timestamptz;
ALTER TABLE samson_enrollment_pos_attempts ADD COLUMN IF NOT EXISTS callback_order_history jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE samson_enrollment_pos_attempts ADD COLUMN IF NOT EXISTS competing_proofs jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE TABLE IF NOT EXISTS samson_enrollment_initial_payments (
  enrollment_id text PRIMARY KEY REFERENCES samson_plan_enrollments(id),
  environment text NOT NULL CHECK (environment IN ('production','sandbox')),
  merchant_id text NOT NULL,
  payment_id text NOT NULL,
  order_id text NOT NULL,
  proof jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(environment,merchant_id,payment_id),
  UNIQUE(environment,merchant_id,order_id)
);
