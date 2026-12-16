# Storefront signup and on-site checkout

Owner pages use the existing private owner sign-in. No passwords or access keys belong in page URLs, screenshots, logs, or this repository.

- `/storefront/onsite`: owner selects services, saves the customer request, confirms the exact service/tax totals and future first-of-month billing date, then opens the customer's Subscription on the same device.
- `/storefront/onsite/preview`: clearly labeled local simulation. It creates no request, signature, stored card, payment, email or subscription and does not open Square.
- `/api/checkout/onsite?check=ready`: authenticated read-only connection and account checks. No activation flags are changed.

Public emailed approvals remain unchanged. On-site approval stores `delivery=onsite` and `agreement_email_status=none`; it does not queue the pre-payment agreement email. After real completion, the owner must share the private customer copy or arrange a printed/saved copy. The website does not claim Square stores the custom signed Subscription or that a receipt email was delivered.

## Payment boundaries

The existing online card route uses Square's `CHARGE_AND_STORE` flow. A Reader or online Apple Pay initial payment uses a separately entered regular card with `STORE` authorization for future monthly billing. A tap/wallet payment never becomes the recurring card automatically.

Each initial method is reserved against the signed, frozen plan. An uncertain payment or handoff cannot generate another initial payment or website launch. A verified initial payment/order has a unique environment/merchant/enrollment binding before billing setup. Subscription creation uncertainty is recovered by lookup, never a blind new enrollment.

Reader launches are owner-only, production-only, exact-gross and one-use from the website. The fixed callback is `https://www.samsonwindowcleaning.com/api/checkout/pos-return`. Its signed state and stored attempt are checked before authoritative order/tender/payment reads. Public return URLs cannot approve a plan. Order hints alone cannot replace a verified payment or manufacture a financial conflict. Authenticated recovery preserves prior hints and competing verified proofs privately.

The POS API does not provide a merchant idempotency key or Sandbox launch. Reopening a copied raw Square deep link can still create another sale outside the website's controls. Modern POS note/application attribution must be established on the intended account before enabling this route; mock response fields are not evidence of that attribution.

## Activation checks

New methods default off. In addition to the existing approved-plan/customer-sync connection:

- On-site signup requires `SAMSON_ONSITE_CHECKOUT=1`.
- Reader requires `SAMSON_POS_CHECKOUT=1`, `SAMSON_POS_CALLBACK_REGISTERED=1`, and `SAMSON_POS_BINDING_VERIFIED=1`, plus actual order/payment read permissions and account validation.
- Online Apple Pay requires `SAMSON_APPLE_PAY_CHECKOUT=1`, `SAMSON_APPLE_PAY_DOMAIN_VERIFIED=1`, the exact domain association file, public HTTPS byte verification and a supported device/browser.

The existing strict SDK Content Security Policy is retained. Its issuer challenge and physical Reader behavior still require an actual approved device check. On a merchant device, online Apple Pay is hidden; customer Apple Pay can be used through the Reader after activation.

Migration `016-enrollment-pos.sql` is additive and runs during hosted startup. It adds no provider records or money movement. Existing customer sync, fixed approved prices, and existing native recurring invoice series are preserved. The website retains the service/tax breakdown; the current native subscription amount is a gross fixed amount, not a claim of configured Square tax-report itemization.

No live charge, card save, customer email, invoice or subscription is a software test. A separate owner-operated Reader validation must have an exact amount, owner/test identity and no monthly billing; the known-account customer used by read-only verification is never a test payment target.

## Validation

The focused suites cover prior emailed approvals, exact consent and pricing, customer identity mapping, card recovery, one-shot Reader issuance, callbacks, owner recovery, atomic payment ownership, account/readiness checks, middleware and future monthly billing. Provider and database test doubles make no live calls. Run the relevant `*.test.cjs` files with `node --test`, followed by `node node_modules/next/dist/bin/next build`.

## Subscription wording versions

New approvals use `storefront-approved-plan-2026-12-16-v3`, with the general
month-to-month, service/access, selected-interior, payment and cancellation
wording from the saved owner-approved Dain review. Each new approval uses its
own agreed scope, service location, amounts and billing date. It does not copy
Dain's personal details, glass exclusions, past payment or visit date.

The owner review, customer signing page and fictional preview use the same
current wording. The preview remains nonbinding local screen state. Historical
v1 and taxed v2 approvals keep their original exact text and hashes; they are
readable but cannot be submitted as new approvals. Existing signatures and
payment reservations are not migrated or replaced by this wording release.

The wording follows the implemented future first-of-month billing date. It
does not claim that the software verifies a completed cleaning before billing.
