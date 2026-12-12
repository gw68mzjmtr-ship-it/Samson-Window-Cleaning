ALTER TABLE samson_residential_estimates
 ADD COLUMN IF NOT EXISTS notification_status text NOT NULL DEFAULT 'queued' CHECK (notification_status IN ('queued','sending','sent','review_required')),
 ADD COLUMN IF NOT EXISTS notification_attempts integer NOT NULL DEFAULT 0 CHECK (notification_attempts BETWEEN 0 AND 10),
 ADD COLUMN IF NOT EXISTS notification_next_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN IF NOT EXISTS notification_sent_at timestamptz,
 ADD COLUMN IF NOT EXISTS notification_last_error text,
 ADD COLUMN IF NOT EXISTS notification_lease_at timestamptz;

CREATE INDEX IF NOT EXISTS samson_estimate_notifications_due
 ON samson_residential_estimates(notification_next_at)
 WHERE notification_status IN ('queued','sending');

ALTER TABLE samson_storefront_signups
 ADD COLUMN IF NOT EXISTS notification_status text NOT NULL DEFAULT 'queued' CHECK (notification_status IN ('queued','sending','sent','review_required')),
 ADD COLUMN IF NOT EXISTS notification_attempts integer NOT NULL DEFAULT 0 CHECK (notification_attempts BETWEEN 0 AND 10),
 ADD COLUMN IF NOT EXISTS notification_next_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN IF NOT EXISTS notification_sent_at timestamptz,
 ADD COLUMN IF NOT EXISTS notification_last_error text,
 ADD COLUMN IF NOT EXISTS notification_lease_at timestamptz;

CREATE INDEX IF NOT EXISTS samson_signup_notifications_due
 ON samson_storefront_signups(notification_next_at)
 WHERE notification_status IN ('queued','sending');
