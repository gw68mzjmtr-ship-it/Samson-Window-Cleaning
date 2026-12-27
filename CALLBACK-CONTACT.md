# Callback contact intake

The homepage includes a manual callback form after the service choices. Name, email and U.S. phone are required; the message is optional. The former modal popup has been removed. A separate small lower-right text box appears on the homepage and exterior-service pages. It opens after 30 visible seconds once per browser session, deferring during menus, videos, forms and other dialogs. Visitors can also open it using Text Samson. It does not block the page or automatically take focus. Session storage contains only a prompt-dismissal flag.

The text box uses an RFC 5724 SMS link to the existing published business contact, 980-249-7738. The visitor reviews the draft in their own texting app and taps Send there. No website SMS provider, new phone service or automatic SMS sending is configured. Body prefill varies by phone and app; the draft stays visible with Copy message, phone and callback fallbacks. Desktop browser checks can verify the URI and layout, but cannot establish physical iPhone/Android composer behavior. Draft text stays in page memory, not browser storage or the website database.

Submission permits a call or email about this request only. It does not enroll the visitor in texts, marketing, cleaning, payment or Square. The same frozen UUID/body is retried after an uncertain response. The accepted request and queued owner notification are saved atomically in `samson_callback_requests`.

## Release order

1. Test the callback model, store, route, notification worker and Apps Script with fictional data. Build the website.
2. Update the existing Google Apps Script relay using `scripts/estimate-mail-relay.gs`, preserving its deployment URL, execute-as account and access. Select a new version of the existing deployment. Website deployment alone does not update Apps Script. No new Google scopes are needed for this additive MailApp branch.
3. Deploy the website. Startup applies migration 019, in addition to all prior migrations.
4. Confirm the callback table exists, the intended relay is configured and its callback branch is deployed. Only then set `SAMSON_CALLBACK_REQUESTS_READY=1` on the existing Render service and deploy that setting.
5. Confirm the public GET `/api/checkout/callback` returns only `{ "available": true }`, and inspect desktop and phone layouts. GET is side-effect free. Do not create a real customer request or send a live test email without an explicit test instruction.

When callback readiness is off or its availability check fails, the footer shows the business phone instead of an unusable callback form. The separate text-app link remains available without the email relay. The callback form promises receipt and follow-up within 24 hours; it does not claim an email was already delivered.

## Notifications and recovery

The existing notification worker checks this source every minute, independently of the other intake sources. Google sends a fixed `New Samson callback request` subject to `zach@samsonwindowcleaning.com`; Reply-To is the validated customer email. The plain-text message includes contact information, the optional message, form source, contact permission, received time and request reference. There is no customer email and no private owner link in a callback notification.

Database notification statuses are `queued`, `sending`, `sent` and `review_required`. The existing lease/backoff logic retries definite delivery failures up to ten attempts. The relay records a separate `callback-<request-id>` claim. An ambiguous send becomes `review_required` instead of blindly sending another email. Check the saved request and delivery status before contacting the customer or manually sending another notification. Never reset an ambiguous claim without checking for an already delivered message.

There is no new owner dashboard in this release; requests are reviewed in the owner's email. Database access remains private. Retention follows the existing privacy policy. Existing estimate, agreement, Square, payment and scheduling flows are unchanged.
