# Callback contact intake

The homepage includes a manual callback form after the three service choices. Name, email and U.S. phone are required; the message is optional. A homepage-only dialog offers the same form after 30 visible seconds, once per browser session. It defers during menus, videos, forms and other dialogs; using the contact form suppresses the prompt. Session storage contains only a prompt-dismissal flag.

Submission permits a call or email about this request only. It does not enroll the visitor in texts, marketing, cleaning, payment or Square. The same frozen UUID/body is retried after an uncertain response. The accepted request and queued owner notification are saved atomically in `samson_callback_requests`.

## Release order

1. Test the callback model, store, route, notification worker and Apps Script with fictional data. Build the website.
2. Update the existing Google Apps Script relay using `scripts/estimate-mail-relay.gs`, preserving its deployment URL, execute-as account and access. Select a new version of the existing deployment. Website deployment alone does not update Apps Script. No new Google scopes are needed for this additive MailApp branch.
3. Deploy the website. Startup applies migration 019, in addition to all prior migrations.
4. Confirm the callback table exists, the intended relay is configured and its callback branch is deployed. Only then set `SAMSON_CALLBACK_REQUESTS_READY=1` on the existing Render service and deploy that setting.
5. Confirm the public GET `/api/checkout/callback` returns only `{ "available": true }`, and inspect desktop and phone layouts. GET is side-effect free. Do not create a real customer request or send a live test email without an explicit test instruction.

When readiness is off or the availability check fails, the site shows the business phone instead of an unusable form and does not open the automatic dialog. The form promises receipt and follow-up within 24 hours; it does not claim an email was already delivered.

## Notifications and recovery

The existing notification worker checks this source every minute, independently of the other intake sources. Google sends a fixed `New Samson callback request` subject to `zach@samsonwindowcleaning.com`; Reply-To is the validated customer email. The plain-text message includes contact information, the optional message, form source, contact permission, received time and request reference. There is no customer email and no private owner link in a callback notification.

Database notification statuses are `queued`, `sending`, `sent` and `review_required`. The existing lease/backoff logic retries definite delivery failures up to ten attempts. The relay records a separate `callback-<request-id>` claim. An ambiguous send becomes `review_required` instead of blindly sending another email. Check the saved request and delivery status before contacting the customer or manually sending another notification. Never reset an ambiguous claim without checking for an already delivered message.

There is no new owner dashboard in this release; requests are reviewed in the owner's email. Database access remains private. Retention follows the existing privacy policy. Existing estimate, agreement, Square, payment and scheduling flows are unchanged.
