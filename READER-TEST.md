# Owner Reader diagnostic

Prepared owner page: `/storefront/onsite/reader-test`.
It uses the existing private website owner sign-in. Signing into Square alone
does not authorize this page. The page and its API are never public routes.

Canonical request checks preserve the public HTTPS Host. On Render they also
recognize Next's exact HTTPS `0.0.0.0:$PORT` reconstruction, only with the server
Render flag and exact HTTPS proxy metadata. Forwarded Host is never authority;
owner authentication, POST Origin and signed callback state remain required.

The diagnostic is separate from customer enrollment. It prepares exactly one
production Square POS handoff for **$1.00 USD**, tied to the intended application,
merchant, location and an existing verified owner customer profile. It does not
create a customer, save a card, sign a Subscription, create an invoice, call
CreatePayment, arrange an appointment or start recurring billing.

`SAMSON_READER_PROBE_ENABLED` is off by default. It and the registered-callback
marker must be enabled before issuance. Preparing or deploying this code is not
approval to enable it, issue the link, collect a payment or refund one. A later
owner-operated physical test needs explicit approval for the exact $1 action and
the intended owner profile. No automatic refund is included.

Before any issuance, read-only checks must verify the fixed production account
and an existing owner profile matching the known business contact details.
Missing, ambiguous, incomplete or conflicting matches stop preparation; no new
profile or other customer's profile is substituted. The account-readiness
reference customer is expressly excluded. At the initial read-only production
check on December 16, neither known owner business email nor public business
phone matched an existing customer. That prerequisite needs owner review.

The server commits one account-wide attempt before returning its Square URL.
After an uncertain request, cancellation, timeout or missing callback, use the
status/recovery controls. The website never reissues the handoff. Square POS
does not provide merchant idempotency or revocation for retained mobile-web
payment URLs, so do not reopen, copy or reuse an old Square payment URL.

The registered callback dispatches the separate signed `reader-probe-v1` purpose
to this journal and returns to the protected owner result page. Callback fields
alone are not proof: the server reads the order, its sole card tender and the
authoritative payment, then applies the unchanged strict POS verifier. The
intended customer, amount, location, reference, developer application, card
entry, timestamps and refund state must all match.

Migration 017 adds an immutable shared payment/order claim registry. It locks
the existing enrollment ledger while backfilling and installing its trigger.
Both the old enrollment writers and diagnostic proofs share these uniqueness
constraints. It does not alter a provider payment or an existing customer.

Recovery reads an existing order only. It never takes another payment, stores a
card, starts billing, refunds a charge or turns on customer POS checkout. A
verified diagnostic still requires a separate review before setting the
customer Reader binding flag. A failed proof stays for review.

Automated checks use mocked Square and SQL boundaries. Static migration review
does not establish execution of PostgreSQL trigger behavior. Hosted migration
and schema checks are reported separately, without production financial test
fixtures. A browser viewport check is not a physical iPad/Reader payment test.
