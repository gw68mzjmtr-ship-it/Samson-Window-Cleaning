-- Private photos for owner review of storefront signup requests.
CREATE TABLE IF NOT EXISTS samson_storefront_photos (
 id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{48}$'),
 signup_id text NOT NULL REFERENCES samson_storefront_signups(id),
 sort_order integer NOT NULL CHECK (sort_order BETWEEN 0 AND 2),
 mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
 bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
 sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(signup_id,sort_order)
);
