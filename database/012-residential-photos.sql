-- Private optional house photos for owner review of free estimate requests.
CREATE TABLE IF NOT EXISTS samson_residential_photos (
 id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{48}$'),
 estimate_id text NOT NULL REFERENCES samson_residential_estimates(id),
 sort_order integer NOT NULL CHECK (sort_order BETWEEN 0 AND 3),
 mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
 bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
 sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(estimate_id,sort_order)
);
