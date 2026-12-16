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
