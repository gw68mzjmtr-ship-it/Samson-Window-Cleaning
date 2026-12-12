-- Commercial and HOA assessments remain independent of dates, invoices and payments.
CREATE TABLE IF NOT EXISTS samson_commercial_assessments (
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
 CHECK (record->>'id' = id),
 CHECK (record->>'requestKey' = request_key::text),
 CHECK (record->>'fingerprint' = fingerprint),
 CHECK (record->>'status' = 'new'),
 CHECK (record->>'contactConsent' = 'true')
);
CREATE INDEX IF NOT EXISTS samson_commercial_assessments_created ON samson_commercial_assessments(created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS samson_commercial_notifications_due ON samson_commercial_assessments(notification_next_at) WHERE notification_status IN ('queued','sending');
CREATE TABLE IF NOT EXISTS samson_commercial_photos (
 id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{48}$'),
 assessment_id text NOT NULL REFERENCES samson_commercial_assessments(id),
 sort_order integer NOT NULL CHECK (sort_order BETWEEN 0 AND 3),
 mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
 bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
 sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(assessment_id,sort_order)
);
