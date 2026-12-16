-- Contact-directory sync is independent of signatures, payments and billing.
-- Historical requests are not automatically imported.
CREATE TABLE IF NOT EXISTS samson_square_customer_identities (
 account_key text NOT NULL CHECK (account_key ~ '^[a-f0-9]{64}$'),
 identity_key text NOT NULL CHECK (identity_key ~ '^[a-f0-9]{64}$'),
 email_key text NOT NULL CHECK (email_key ~ '^[a-f0-9]{64}$'),
 phone_key text NOT NULL CHECK (phone_key ~ '^[a-f0-9]{64}$'),
 create_source_id text NOT NULL REFERENCES samson_storefront_signups(id),
 customer_id text,
 create_attempted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account_key,identity_key),
 CHECK (customer_id IS NULL OR customer_id ~ '^[A-Za-z0-9_:\-]{1,192}$')
);
CREATE INDEX IF NOT EXISTS samson_square_customer_identity_email ON samson_square_customer_identities(account_key,email_key);
CREATE INDEX IF NOT EXISTS samson_square_customer_identity_phone ON samson_square_customer_identities(account_key,phone_key);
CREATE TABLE IF NOT EXISTS samson_square_customer_sync (
 signup_id text PRIMARY KEY REFERENCES samson_storefront_signups(id),
 fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
 status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','syncing','synced','review_required')),
 account_key text,
 identity_key text,
 customer_id text,
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
 next_at timestamptz NOT NULL DEFAULT now(),
 synced_at timestamptz,
 last_error text,
 FOREIGN KEY(account_key,identity_key) REFERENCES samson_square_customer_identities(account_key,identity_key),
 CHECK ((account_key IS NULL) = (identity_key IS NULL)),
 CHECK (customer_id IS NULL OR customer_id ~ '^[A-Za-z0-9_:\-]{1,192}$')
);
CREATE INDEX IF NOT EXISTS samson_square_customer_sync_due ON samson_square_customer_sync(next_at,signup_id) WHERE status IN ('queued','syncing');
