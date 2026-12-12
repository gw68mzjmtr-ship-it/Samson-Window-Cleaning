-- Existing approvals default to none. Only an explicit owner approval queues a new email.
ALTER TABLE samson_plan_enrollments
 ADD COLUMN IF NOT EXISTS agreement_email_status text NOT NULL DEFAULT 'none' CHECK (agreement_email_status IN ('none','queued','sending','sent','review_required')),
 ADD COLUMN IF NOT EXISTS agreement_email_attempts integer NOT NULL DEFAULT 0 CHECK (agreement_email_attempts BETWEEN 0 AND 10),
 ADD COLUMN IF NOT EXISTS agreement_email_next_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN IF NOT EXISTS agreement_email_sent_at timestamptz,
 ADD COLUMN IF NOT EXISTS agreement_email_last_error text,
 ADD COLUMN IF NOT EXISTS agreement_email_lease_at timestamptz;

CREATE INDEX IF NOT EXISTS samson_agreement_emails_due
 ON samson_plan_enrollments(agreement_email_next_at)
 WHERE agreement_email_status IN ('queued','sending') AND status<>'superseded';
