# Storefront approval and Square enrollment

Customers choose their proposed size plan and frequency, enter contact/service-address details, and may upload up to three photos. Photos are optional, compressed in the browser, validated on the server and stored privately with the request. Owner notification email contains a private review link; photos are not email attachments. AI scanning is not enabled.

The storefront page presents frequency and business size first, then the contact form and optional photos. The selected exterior plan and monthly estimate appear at the bottom beside the contact-permission checkbox and red **Sign up for this plan** button. That button opens the branded optional interior-cleaning dialog; it does not submit a signup. Customers can finish with exterior-only cleaning or choose interior panes, cadence and optional ladder access. Added interior work requires a fresh review of the updated estimate. Only the final choice submits the frozen customer details and services, with one stable request key across an uncertain response. Closing the dialog leaves the form available for edits.

A quiet **View optional interior cleaning prices** disclosure sits below the exterior plans and before signup. It reads pane prices and the flat ladder fee from the same calculator data as the popup. Viewing prices does not select or submit interior services. The guide and popup explain arranged access through the customer or staff, interior requests as needed when access varies, and dependable access for every-visit interior service. Samson confirms the visit, scope and price directly; this guidance adds no automatic billing or skipped-visit policy.

## Owner approval

Open the review link received at zach@samsonwindowcleaning.com. Confirm the actual scope, first service amount, monthly service amount, and the future first-of-month billing date. New approvals automatically calculate the owner's approved 7.25% sales tax on both service amounts, rounded to cents. Any partial initial period is an agreed initial amount; there is no automatic proration assumption. Previously signed agreement amounts are preserved.

The **Approve and email agreement** button creates a private customer link and queues an email to that signup's customer address. The review page reports queued, sending, sent or needs review. A copy-link fallback remains available. Links expire after seven days; the private signup inbox can generate a fresh review link. Keep owner review links private and send only the customer agreement link to the customer.

Agreement email uses the existing Google relay. A server-generated capability with a separate email-only purpose lets the relay read the exact approved recipient and message from a fixed Samson endpoint. The public relay caller cannot supply a destination or message. Historical rows default to no queued email; only new owner approvals queue customer messages. A Google external-request permission is needed for the relay's authenticated callback. Set `SAMSON_AGREEMENT_EMAIL_READY=1` only after the relay update and Google permission are verified; queued messages retain zero attempts while this flag is off. Duplicate send attempts are suppressed.

Residential free estimates separately support four optional house photos, including direct phone capture. The form asks for front, back, left and right sides where applicable. These remain one-time estimate requests with no subscription or payment enrollment. Their owner notification includes a private residential review link, with full property notes and photos. This link works with the existing owner-only notification relay.

Commercial and HOA assessment requests also support four optional photos through Upload photos or Take a photo. The separate photo/video-link field remains available. Requests save contact details, project scope and private images together, notify the owner by email, and thank the customer with a 24-hour follow-up message. Their distinct private review links cannot open residential or storefront records. They do not create invoices, payments, subscriptions or appointments.

On December 12, 2026, the updated Google relay and external-request permission were verified with one clearly labeled non-binding agreement email addressed only to the owner. The authenticated callback returned the saved agreement, rejected missing and superseded access, and the delivery completed in one attempt with its lease cleared. Replaying the same relay request returned the existing sent result; Gmail contained one message. No agreement was signed and no payment was taken.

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
