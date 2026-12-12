# Storefront approval and Square enrollment

Customers choose their proposed size plan and frequency, enter contact/service-address details, and may upload up to three photos. Photos are optional, compressed in the browser, validated on the server and stored privately with the request. Owner notification email contains a private review link; photos are not email attachments. AI scanning is not enabled.

## Owner approval

Open the review link received at zach@samsonwindowcleaning.com. Confirm the actual scope, first service amount and tax, monthly service amount and tax, and the future first-of-month billing date. Tax is explicitly entered by the owner, not inferred from Dain's address or tax rate. Any partial initial period is an agreed initial amount; there is no automatic proration assumption.

Approval creates a private customer link. Copy and send that link to the customer. This release does not automatically send customer agreement emails. Links expire after seven days; the private signup inbox can generate a fresh review link. Keep owner review links private and send only the customer agreement link to the customer.

Customers review the frozen scope, exact initial and monthly charges, first billing date and cancellation/withdrawal wording, then type their signature and explicitly authorize electronic signing and automatic card billing. The exact agreement, version, hash, signed name and server timestamp are retained. This is Samson's website agreement based on the draft wording, not a signed Square Contract. Dain's existing Square draft is separate.

Changing a quote before payment supersedes its prior agreement link and requires a fresh signature. Once payment is attempted, price edits are blocked and require owner review of the actual Square result.

## Square billing

`SAMSON_APPROVED_PLAN_CHECKOUT=1` enables the payment step. The existing Square live app, merchant and location must match and have all required payment/customer/catalog/subscription permissions. The permission/location check runs before any initial charge.

The initial payment is collected once through Square's hosted card fields using CHARGE_AND_STORE. The verified payment creates a Square saved card and a native Square subscription starting on the agreed future first of the month. Square handles those later charges. The legacy website renewal worker is not used for these enrollments, and no cleaning dates or Zoho appointments are created.

The native subscription amount is the approved monthly total INCLUDING tax; no additional Square `tax_percentage` is applied. Samson retains the approved service/tax split in the agreement record for accounting. Square's static subscription invoice represents the inclusive total, not a separate tax line. Reconcile the split in the accounting system.

Unknown initial payment results cannot trigger another charge. A lost subscription-creation result is recovered by customer-scoped search and authoritative verification only, never by another creation request. A paid but incomplete setup is shown as needing review and cannot be paid again. The worker retries safe card/setup recovery and leaves unresolved results for the owner.

Cancellation and withdrawal requests come to the owner by email. Review and stop the relevant native subscription in Square, verify its effective date and future-charge state, and reply to the customer. The website's signed agreement remains available as a historical record. Scheduling and CRM entry are handled by the owner.

## Validation

Run the approved plan, photo, signup, notification, enrollment store/service/provider and checkout security tests. They use mock providers and no real payments. The explicit `--sandbox-only` provider verification script requires the existing Square sandbox configuration and only creates fictional sandbox records. Never use a real card or production customer for verification.
