-- Contact requests are independent of bookings, invoices and card billing.
CREATE TABLE IF NOT EXISTS samson_storefront_signups (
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
 CHECK (record->'selection'->>'subscriptionConsent' = 'false')
);
CREATE INDEX IF NOT EXISTS samson_storefront_signups_created ON samson_storefront_signups(created_at DESC,id DESC);
