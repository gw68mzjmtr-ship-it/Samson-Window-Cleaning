-- Free estimate requests are independent of bookings, invoices and payments.
CREATE TABLE IF NOT EXISTS samson_residential_estimates (
 id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{48}$'),
 request_key uuid NOT NULL UNIQUE,
 fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
 record jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (record->>'id' = id),
 CHECK (record->>'requestKey' = request_key::text),
 CHECK (record->>'fingerprint' = fingerprint),
 CHECK (record->>'status' = 'new'),
 CHECK (record->>'contactConsent' = 'true'),
 CHECK (record->>'scope' IN ('exterior','inside-and-out','unsure'))
);
CREATE INDEX IF NOT EXISTS samson_residential_estimates_created ON samson_residential_estimates(created_at DESC,id DESC);
