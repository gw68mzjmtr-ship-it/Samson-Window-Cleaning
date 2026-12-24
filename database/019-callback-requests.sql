-- Contact-only callback requests: no estimate, Square customer, dates or billing.
CREATE TABLE IF NOT EXISTS samson_callback_requests (
 id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{48}$'),
 request_key uuid NOT NULL UNIQUE,
 fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
 record jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 notification_status text NOT NULL DEFAULT 'queued' CHECK (notification_status IN ('queued','sending','sent','review_required')),
 notification_attempts integer NOT NULL DEFAULT 0 CHECK (notification_attempts BETWEEN 0 AND 10),
 notification_next_at timestamptz NOT NULL DEFAULT now(),
 notification_sent_at timestamptz,
 notification_last_error text,
 notification_lease_at timestamptz,
 CHECK (jsonb_typeof(record) = 'object'),
 CHECK ((record->>'id' = id) IS TRUE),
 CHECK ((record->>'requestKey' = request_key::text) IS TRUE),
 CHECK ((record->>'fingerprint' = fingerprint) IS TRUE),
 CHECK ((record->>'status' = 'new') IS TRUE),
 CHECK ((record->>'consentVersion' = 'callback-contact-2026-12-24-v1') IS TRUE),
 CHECK ((record->>'source' IN ('footer','popup')) IS TRUE)
);
CREATE INDEX IF NOT EXISTS samson_callback_requests_created ON samson_callback_requests(created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS samson_callback_notifications_due ON samson_callback_requests(notification_next_at) WHERE notification_status IN ('queued','sending');
