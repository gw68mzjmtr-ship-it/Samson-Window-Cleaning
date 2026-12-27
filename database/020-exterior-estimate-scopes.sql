-- Extend only the residential service-scope check. Preserve every saved record
-- and the existing identity, consent, notification and billing safeguards.
DO $$
DECLARE scope_constraint record; scope_count integer := 0;
BEGIN
 FOR scope_constraint IN
  SELECT conname FROM pg_constraint
  WHERE conrelid='samson_residential_estimates'::regclass AND contype='c'
    AND regexp_replace(pg_get_constraintdef(oid),'[[:space:]()]','','g') IN (
     $old$CHECKrecord->>'scope'::text=ANYARRAY['exterior'::text,'inside-and-out'::text,'unsure'::text]$old$,
     $current$CHECKrecord->>'scope'::text=ANYARRAY['exterior'::text,'inside-and-out'::text,'unsure'::text,'gutter-cleaning'::text,'pressure-washing'::text,'soft-washing'::text]$current$
    )
 LOOP
  EXECUTE format('ALTER TABLE samson_residential_estimates DROP CONSTRAINT %I',scope_constraint.conname);
  scope_count := scope_count + 1;
 END LOOP;
 IF scope_count <> 1 THEN RAISE EXCEPTION 'Expected exactly one known residential scope constraint; no changes committed.'; END IF;
 ALTER TABLE samson_residential_estimates ADD CONSTRAINT samson_residential_estimates_scope_check
  CHECK (record->>'scope' IN ('exterior','inside-and-out','unsure','gutter-cleaning','pressure-washing','soft-washing'));
END $$;
