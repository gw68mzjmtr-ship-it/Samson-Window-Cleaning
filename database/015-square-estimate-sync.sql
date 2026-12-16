-- Allow an immutable estimate contact to be the directory creation source.
-- Existing storefront source IDs and customer mappings stay unchanged.
ALTER TABLE samson_square_customer_identities DROP CONSTRAINT IF EXISTS samson_square_customer_identities_create_source_id_fkey;
ALTER TABLE samson_square_customer_identities ADD COLUMN IF NOT EXISTS create_contact jsonb;

CREATE TABLE IF NOT EXISTS samson_square_estimate_sync (
 source_kind text NOT NULL CHECK (source_kind IN ('residential','commercial')),
 source_id text NOT NULL CHECK (source_id ~ '^[a-f0-9]{48}$'),
 residential_id text REFERENCES samson_residential_estimates(id),
 commercial_id text REFERENCES samson_commercial_assessments(id),
 fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
 status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','syncing','synced','review_required')),
 account_key text,
 identity_key text,
 customer_id text,
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts>=0),
 next_at timestamptz NOT NULL DEFAULT now(),
 synced_at timestamptz,
 last_error text,
 PRIMARY KEY(source_kind,source_id),
 FOREIGN KEY(account_key,identity_key) REFERENCES samson_square_customer_identities(account_key,identity_key),
 CHECK ((source_kind='residential' AND residential_id IS NOT NULL AND residential_id=source_id AND commercial_id IS NULL) OR (source_kind='commercial' AND commercial_id IS NOT NULL AND commercial_id=source_id AND residential_id IS NULL)),
 CHECK ((account_key IS NULL)=(identity_key IS NULL)),
 CHECK (customer_id IS NULL OR customer_id ~ '^[A-Za-z0-9_:\-]{1,192}$')
);
CREATE INDEX IF NOT EXISTS samson_square_estimate_sync_due ON samson_square_estimate_sync(next_at,source_kind,source_id) WHERE status IN ('queued','syncing');
