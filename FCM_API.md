# EN-Time HR Android push API

The Android app uses native Firebase Cloud Messaging for Firebase project `en-timehr-33179`. The following routes belong in the website backend’s existing `PushNotificationsModule`. Both require the employee’s existing Bearer access token. Resolve employee and company ownership from the authenticated session and the employee record.

## Register or replace a token

`POST /push-notifications/mobile/register`

```json
{
  "installationId": "2a64d123-b2f6-4eef-93a9-56a3e565d971",
  "fcmToken": "<native Android FCM token>",
  "platform": "android"
}
```

Return `204 No Content` or a successful `2xx` JSON response. Validate the UUID, platform, and a nonempty token with a reasonable length bound. Make repeated identical registrations idempotent. The app keeps the same installation ID for token rotations and sends the replacement token through this endpoint.

Register multiple installations per employee. Within a transaction, upsert by installation ID and ensure an active FCM token can only belong to one installation and account. When a shared device signs into a different account and supplies its current token, atomically replace the previous association. An authenticated employee must never be able to list or delete another employee’s devices. Associate routing with the employee’s verified company, and handle company moves or disabled accounts when selecting recipients.

## Deregister an installation

`DELETE /push-notifications/mobile/devices/:installationId`

There is no request body. Return `204 No Content` even when the caller has no matching registration. Restrict the removal to the employee and company from the verified session. The Android app calls this before logout when it can reach the server. Expire inactive registrations and exclude revoked or disabled employee accounts when sending so a failed or offline logout does not leave a permanent notification destination.

## Sending and auditing

Initialize Firebase Admin once with modular imports from `firebase-admin/app` and `firebase-admin/messaging`. Use the service account already deployed at `/var/www/openhrm/HRMS-PWA/backend/secrets/firebase-service-account.json`. Keep the file and its contents outside frontend code and logs.

Use an FCM **notification** payload so Android can display it while the app is in the background or closed. Use the existing `default` Android notification channel. The app opens its Notifications screen on a tap after the employee is authenticated. A generic visible payload is sufficient.

```json
{
  "notification": {
    "title": "EN-Time HR",
    "body": "You have a new update."
  },
  "android": {
    "notification": { "channelId": "default" }
  }
}
```

Resolve authorized recipients before sending. Keep payroll data, message content, employee names, and other confidential data out of the push payload. Write internal audit records with the tenant, event type, recipient or internal registration ID, attempt time, and outcome. Keep raw tokens, private keys, and confidential message text out of logs and audit rows. Deactivate only the exact token reported as unregistered, so a delayed failure cannot remove a replacement token. Retry transient failures with backoff and record permanent failures without retrying them.

## Verification

Use an approved test employee and a physical Android phone. Check registration on two devices, rotation on one installation, tenant isolation, invalid token cleanup, and logout. Send a generic notification with the app open, in the background, and closed, then tap it to confirm the Notifications screen opens. Leave existing browser push subscriptions and HRMS event logic intact. Confirm authorization with a test account from a second company.
