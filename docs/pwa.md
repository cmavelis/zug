# PWA and push notifications

The app is installable as a PWA and can send web push notifications for
"your turn", "match finished", and pokes (alongside the existing Discord DMs).

## Setup

Generate a VAPID key pair once and add it to the server env:

```sh
npx web-push generate-vapid-keys
```

```sh
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:you@example.com   # optional; defaults to HOST_URL if https
```

Without these, push is disabled.

## Where users turn it on

Push is in preview, so there's no on/off toggle in the nav yet.
Users turn notifications on under **App notifications** on `/settings`,
which they reach from:

- signed in: **Notification settings** in the Clerk account menu;
- guest: the bell button next to **Sign in**.

Visitors who are neither don't see a way in, and `/settings` asks them to
sign in or start a game as a guest. On iOS, notifications only work after
adding the app to the home screen.

## Testing

`/push-test` (linked from `/settings`) shows push support, permission,
service worker and server key status, and has buttons to create a guest,
enable notifications and send a test push to your own devices. It works on
desktop browsers against `localhost:8000` (`npm run build && npm run server:dev`).

iOS (16.4+) needs an HTTPS deployment and the app added to the home screen
(**Share → Add to Home Screen**) before push is available; in the
installed app, open **Notification settings** (or the guest bell), then
**Run the notification test**.
