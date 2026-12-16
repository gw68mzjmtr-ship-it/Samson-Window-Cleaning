# Storefront signup to Square Customer Directory

Completed storefront requests save contact details, optional website photos, and a separate durable customer-sync job atomically. The form explicitly permits saving contact details and selected services in Square. A Next.js after-response task starts the sync; the existing minute worker retries independently. Customer submission does not authorize a card, payment, invoice, Subscription, or a date hold.

Enable new requests with `SAMSON_SQUARE_CUSTOMER_SYNC=1` after migration 014 and the checks below. Historical requests are not backfilled. Disabling this setting pauses new queueing and retry work; existing mappings stay available for enrolled customer verification.

The directory adapter checks the configured application, merchant, location and customer read/write scopes, searches complete exact email and normalized US-phone result sets, and reuses a single nonconflicting identity. Partial, split, duplicate or conflicting matches require owner review. Existing contact fields and reference IDs are preserved. New contacts include business/contact name, email, phone and service address. Sparse versioned Other details notes include the requested service/add-ons, base estimate, source marker and unsigned/unpaid status. Photos and private website links remain private on the website.

PostgreSQL signup and contact identity advisory locks serialize concurrent requests. A durable account-bound creation intent fixes the original source, body and idempotency key before creation. Ambiguous responses retry that same intent; after 24 hours, only lookup is permitted. The provider customer ID is saved before note updates. Notes preserve existing text and use a marker to make replay harmless. Ten failed attempts or an identity conflict become owner review instead of silently creating another customer. The private storefront review shows sync status separately from signature, payment and billing status.

New payment enrollments verify the signup mapping and live contact identity and use that same customer ID. Existing enrollment customer references, paid records, cards and native recurring billing stay unchanged. All payment/card/reference/amount checks remain in place. No Zoho or Housecall Pro record is created by contact sync.

## Verification

Safe local tests: `node --test square-customer-sync.test.cjs square-customer-directory.test.cjs storefront-signup.test.cjs storefront-signup-flow.test.cjs approved-enrollment-service.test.cjs enrollment-square.test.cjs enrollment-store.test.cjs live-checkout-security.test.cjs`.

Hosted fictional sandbox contact-only check: `node scripts/verify-square-customer-sync-sandbox.cjs --sandbox-only`. It only reads the hosted sandbox environment setting and can call sandbox customer/location endpoints. It cannot create a card, charge, invoice or Subscription, or send mail.

Hosted production account check: `node scripts/verify-square-customer-directory-live.cjs --read-only`. This fixed read-only transport verifies the intended existing Square account/location/customer and directory permissions; it cannot mutate anything. Do not use a production payment or Subscription as a connectivity test.

An ambiguous match needs owner reconciliation of the customer identity before an operator requeues that specific saved request. Never delete/recreate a contact or change a signed/paid enrollment to bypass review. Existing signed prices and automatic-billing approvals are separate immutable records.

## Residential and commercial / HOA estimates

Migration 015 adds a source-kind/source-ID queue with foreign keys to the two estimate tables and an immutable normalized contact snapshot in the shared customer identity table. Enable future estimate requests with `SAMSON_SQUARE_ESTIMATE_SYNC=1` while the customer sync flag remains enabled. Each form displays and submits its v2 Square-storage consent. Public intake rejects stale/missing consent versions; historical records are checked against their saved original consent and are not backfilled.

Both forms save their request, photos and queue atomically before a deferred contact-only sync. They share the existing account, contact identity locks and creation intent with storefronts, including recovery of an uncertain create initiated by another request type. Namespaced source IDs prevent identical IDs from different tables sharing a note or idempotency key. Repeated properties add request-specific notes; existing Square contact, primary company, address and reference fields are preserved. Conflicting names/organizations or unsupported phone identities become owner review while the original request stays saved.

Residential records include their supplied structured service address. Commercial/HOA records use their freeform site address without inventing city/state/ZIP. Square Other details contain requested scope, property information, frequency/timing and an explicitly unpriced/unbooked lead status. The local safety bounds are 6,000 characters per addition and 12,000 for the combined note; these are application bounds, not claimed Square API limits. A bounded excerpt is labeled when necessary. URLs are omitted/redacted, and photo/video links, uploaded photos and the full original record remain in private website storage. No owner capability, signing link, card authorization or price is generated for an estimate.

The hosted history audit before activation found four residential requests (two owner-labeled tests, two fictional tests) and one commercial request (owner-labeled test), all v1 consent; no other requests. None were queued/imported. Existing owner emails and thank-you behavior remain unchanged. No production email, payment, invoice, Subscription or appointment is created as a test.

Safe extension tests: `node --test square-estimate-sync.test.cjs residential-estimate.test.cjs commercial-assessment.test.cjs square-customer-sync.test.cjs square-customer-directory.test.cjs storefront-signup.test.cjs storefront-signup-flow.test.cjs approved-enrollment-service.test.cjs enrollment-square.test.cjs enrollment-store.test.cjs live-checkout-security.test.cjs`.

Hosted lead-only provider check: `node scripts/verify-square-estimate-sync-sandbox.cjs --sandbox-only`. It verifies both fictional intake profiles, long request notes, note replay, saved customer reuse and freeform commercial address handling. Its transport allows only sandbox customer/location endpoints.

## New storefront approvals and automatic status updates

The signup, in-person, home estimate and commercial/HOA handlers save a directory job in the same database transaction as a new consented request. A paused connection keeps new jobs locally. No worker sends contacts unless SAMSON_SQUARE_CUSTOMER_SYNC is on. Estimates also require SAMSON_SQUARE_ESTIMATE_SYNC. There is no bulk import. A phone number that cannot safely identify a US directory customer or a conflicting email/phone match needs manual review.

New v4 storefront requests also disclose plan updates. Migration 018 adds a retry ledger. The minute worker uses the original verified customer mapping and the current enrollment to maintain one section of the Square customer note per signup. It updates approved services, first and monthly totals with tax, first recurring date, signing progress, payment review and confirmed setup. The original estimate remains dated. A revised plan replaces only the managed section. Never edit that section manually. Other notes remain intact. If the section is edited, too long or ambiguous, check the private request and Square customer before taking further action.

The update is independent of billing. It cannot create payments, save cards, change a subscription or reissue a Reader handoff. Existing requests retain their consent and terms. No photos, private website links, signature text or billing credentials belong in the directory. Check the Square subscription itself for changes made after enrollment.

On the private on-site page, use **Check connection** to verify customer sync settings and directory permissions. For individual requests use the owner review page. An unavailable provider, interrupted response or restart leaves work queued for retry. The tests use an isolated local database and a fictional Square transport.
