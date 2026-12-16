-- Preparation only. This migration never requests a Square payment.
BEGIN;
SELECT pg_advisory_xact_lock(715235704,0);
-- Serialize old enrollment writers through the backfill and trigger install.
LOCK TABLE public.samson_enrollment_initial_payments IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS public.samson_square_payment_claims (
  owner_kind text NOT NULL CHECK (owner_kind IN ('enrollment','reader-probe')),
  owner_id text NOT NULL CHECK (owner_id ~ '^[a-f0-9]{48}$'),
  environment text NOT NULL CHECK (environment IN ('production','sandbox')),
  merchant_id text NOT NULL CHECK (merchant_id ~ '^[-A-Za-z0-9_:]{1,192}$'),
  payment_id text NOT NULL CHECK (payment_id ~ '^[-A-Za-z0-9_:]{1,192}$'),
  order_id text NOT NULL CHECK (order_id ~ '^[-A-Za-z0-9_:]{1,192}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_kind,owner_id),
  UNIQUE(environment,merchant_id,payment_id),
  UNIQUE(environment,merchant_id,order_id)
);

CREATE TABLE IF NOT EXISTS public.samson_reader_probes (
  id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{48}$'),
  account_key text NOT NULL UNIQUE CHECK (account_key ~ '^[a-f0-9]{64}$'),
  environment text NOT NULL CHECK (environment='production'),
  merchant_id text NOT NULL,
  application_id text NOT NULL,
  location_id text NOT NULL,
  customer_id text NOT NULL,
  owner_label text NOT NULL CHECK (length(owner_label) BETWEEN 1 AND 160),
  amount_cents integer NOT NULL CHECK (amount_cents=100),
  currency text NOT NULL CHECK (currency='USD'),
  record jsonb NOT NULL,
  state_hash text NOT NULL CHECK (state_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('issued','review','verified')),
  callback_order_id text CHECK (callback_order_id ~ '^[-A-Za-z0-9_:]{1,192}$'),
  consumed_at timestamptz,
  callback_order_history jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(callback_order_history)='array' AND jsonb_array_length(callback_order_history)<=16),
  proof jsonb,
  competing_proofs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(competing_proofs)='array' AND jsonb_array_length(competing_proofs)<=4),
  conflict_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
  ,UNIQUE(environment,merchant_id,application_id,location_id)
  ,CHECK ((record->>'id'=id AND record->>'enrollmentId'=id AND record->>'customerId'=customer_id AND (record->>'amountCents')::integer=100) IS TRUE)
  ,CHECK (status<>'verified' OR proof IS NOT NULL)
);

CREATE OR REPLACE FUNCTION public.samson_immutable_payment_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  RAISE EXCEPTION 'Recorded Square payment ownership is immutable';
END;
$$;
DROP TRIGGER IF EXISTS samson_square_claims_immutable ON public.samson_square_payment_claims;
CREATE TRIGGER samson_square_claims_immutable BEFORE UPDATE OR DELETE ON public.samson_square_payment_claims
FOR EACH ROW EXECUTE FUNCTION public.samson_immutable_payment_identity();
DROP TRIGGER IF EXISTS samson_square_claims_no_truncate ON public.samson_square_payment_claims;
CREATE TRIGGER samson_square_claims_no_truncate BEFORE TRUNCATE ON public.samson_square_payment_claims
FOR EACH STATEMENT EXECUTE FUNCTION public.samson_immutable_payment_identity();

CREATE OR REPLACE FUNCTION public.samson_claim_square_payment(
  claim_kind text,claim_owner text,claim_environment text,claim_merchant text,claim_payment text,claim_order text
) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE existing public.samson_square_payment_claims%ROWTYPE;
BEGIN
  INSERT INTO public.samson_square_payment_claims(owner_kind,owner_id,environment,merchant_id,payment_id,order_id)
  VALUES(claim_kind,claim_owner,claim_environment,claim_merchant,claim_payment,claim_order)
  ON CONFLICT(owner_kind,owner_id) DO NOTHING;
  SELECT * INTO STRICT existing FROM public.samson_square_payment_claims
  WHERE owner_kind=claim_kind AND owner_id=claim_owner;
  IF existing.environment IS DISTINCT FROM claim_environment
    OR existing.merchant_id IS DISTINCT FROM claim_merchant
    OR existing.payment_id IS DISTINCT FROM claim_payment
    OR existing.order_id IS DISTINCT FROM claim_order THEN
    RAISE EXCEPTION 'Square payment ownership conflict';
  END IF;
END;
$$;

-- Backfill fails closed on any cross-owner payment/order collision.
SELECT public.samson_claim_square_payment('enrollment',enrollment_id,environment,merchant_id,payment_id,order_id)
FROM public.samson_enrollment_initial_payments;

CREATE OR REPLACE FUNCTION public.samson_claim_enrollment_initial_payment() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.samson_claim_square_payment('enrollment',NEW.enrollment_id,NEW.environment,NEW.merchant_id,NEW.payment_id,NEW.order_id);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS samson_enrollment_initial_payment_claim ON public.samson_enrollment_initial_payments;
CREATE TRIGGER samson_enrollment_initial_payment_claim BEFORE INSERT ON public.samson_enrollment_initial_payments
FOR EACH ROW EXECUTE FUNCTION public.samson_claim_enrollment_initial_payment();
DROP TRIGGER IF EXISTS samson_enrollment_initial_payment_immutable ON public.samson_enrollment_initial_payments;
CREATE TRIGGER samson_enrollment_initial_payment_immutable BEFORE UPDATE OR DELETE ON public.samson_enrollment_initial_payments
FOR EACH ROW EXECUTE FUNCTION public.samson_immutable_payment_identity();
DROP TRIGGER IF EXISTS samson_enrollment_initial_payment_no_truncate ON public.samson_enrollment_initial_payments;
CREATE TRIGGER samson_enrollment_initial_payment_no_truncate BEFORE TRUNCATE ON public.samson_enrollment_initial_payments
FOR EACH STATEMENT EXECUTE FUNCTION public.samson_immutable_payment_identity();

CREATE OR REPLACE FUNCTION public.samson_protect_reader_probe() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Reader probe issuance cannot be deleted'; END IF;
  -- Reapplying this function also hardens an already-created table: PostgreSQL
  -- CHECK expressions alone accept NULL when a JSON identity key is missing.
  IF (NEW.record->>'id'=NEW.id AND NEW.record->>'enrollmentId'=NEW.id
    AND NEW.record->>'customerId'=NEW.customer_id AND (NEW.record->>'amountCents')::integer=100) IS NOT TRUE THEN
    RAISE EXCEPTION 'Reader probe record identity is incomplete or mismatched';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'issued' OR NEW.proof IS NOT NULL OR NEW.consumed_at IS NOT NULL OR NEW.callback_order_id IS NOT NULL
      OR NEW.conflict_at IS NOT NULL OR NEW.callback_order_history<>'[]'::jsonb OR NEW.competing_proofs<>'[]'::jsonb THEN
      RAISE EXCEPTION 'A reader probe must start as one unused issuance';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status='verified' AND NEW.proof IS NULL THEN
    RAISE EXCEPTION 'Verified reader probe requires retained proof';
  END IF;
  IF (NEW.id,NEW.account_key,NEW.environment,NEW.merchant_id,NEW.application_id,NEW.location_id,NEW.customer_id,NEW.owner_label,NEW.amount_cents,NEW.currency,NEW.record,NEW.state_hash,NEW.expires_at,NEW.created_at)
    IS DISTINCT FROM
    (OLD.id,OLD.account_key,OLD.environment,OLD.merchant_id,OLD.application_id,OLD.location_id,OLD.customer_id,OLD.owner_label,OLD.amount_cents,OLD.currency,OLD.record,OLD.state_hash,OLD.expires_at,OLD.created_at) THEN
    RAISE EXCEPTION 'Reader probe issuance is immutable';
  END IF;
  IF OLD.consumed_at IS NOT NULL AND NEW.consumed_at IS DISTINCT FROM OLD.consumed_at THEN
    RAISE EXCEPTION 'Reader probe state cannot be reused';
  END IF;
  IF (OLD.status<>'issued' AND NEW.status='issued') OR (OLD.proof IS NOT NULL AND NEW.proof IS DISTINCT FROM OLD.proof)
    OR (OLD.proof IS NOT NULL AND NEW.callback_order_id IS DISTINCT FROM OLD.callback_order_id)
    OR (OLD.conflict_at IS NOT NULL AND NEW.conflict_at IS DISTINCT FROM OLD.conflict_at) THEN
    RAISE EXCEPTION 'Reader probe payment identity is immutable';
  END IF;
  IF NEW.proof IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.samson_square_payment_claims
    WHERE owner_kind='reader-probe' AND owner_id=NEW.id AND environment=NEW.environment
      AND merchant_id=NEW.merchant_id AND payment_id=NEW.proof->>'paymentId' AND order_id=NEW.proof->>'orderId'
  ) THEN RAISE EXCEPTION 'Reader probe proof has no matching payment claim'; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS samson_reader_probe_immutable ON public.samson_reader_probes;
CREATE TRIGGER samson_reader_probe_immutable BEFORE INSERT OR UPDATE OR DELETE ON public.samson_reader_probes
FOR EACH ROW EXECUTE FUNCTION public.samson_protect_reader_probe();
DROP TRIGGER IF EXISTS samson_reader_probe_no_truncate ON public.samson_reader_probes;
CREATE TRIGGER samson_reader_probe_no_truncate BEFORE TRUNCATE ON public.samson_reader_probes
FOR EACH STATEMENT EXECUTE FUNCTION public.samson_immutable_payment_identity();
COMMIT;
