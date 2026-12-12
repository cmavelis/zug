# PWA / push notifications: remaining work

Status as of 2026-11-28 (branch `pwa-push-notifications`, rebased onto `dev`).
Install, subscribe and test push all work locally. Move this list into the PR
description, or delete the file, before merging.

## Before deploying

- [ ] Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` on each Railway
      environment (`npx web-push generate-vapid-keys`). Use different keys per
      environment, and don't rotate them later: rotating invalidates every
      existing subscription.
- [ ] Set `VAPID_SUBJECT` to a real `mailto:` address. Otherwise it falls back
      to `HOST_URL` (if https) or `mailto:admin@example.com`.
- [ ] On the deployed dev site, run `/push-test` from an installed iOS app and
      from a desktop browser.

## Before going public

Push is live but low-key: the on/off toggle isn't in the nav. Notifications live on
`/settings`, which links to `/push-test`. Signed-in users reach it from the
Clerk account menu; guests from the bell next to Sign in. Visitors who are
neither don't see a way in.

- [ ] Decide whether to put `<NotificationToggle v-if="userName" />` back in
      the `App.vue` nav as well.

## Needs manual testing

- [ ] Subscription re-sync (`usePushSubscriptionSync`). Confirm that:
  - a guest who turns notifications on and then signs in with Clerk gets
    pushes as the Clerk user;
  - switching Clerk accounts moves the subscription to the new account;
  - signing out with no guest stored turns the bell off and removes the
    server record.

## Known gaps

- [ ] **Signing out with guest data present keeps notifications on, as the
      guest.** Guest data stays in localStorage after a Clerk sign-in, so on
      sign-out the subscription moves to that guest rather than being removed.
      Decide whether that's wanted.
- [ ] **Stale name after sign-out (pre-existing).** `clerkUsername` in
      `useClerkUser` is never cleared on sign-out, so the nav keeps showing
      the old name until reload.
- [ ] **No type-check on server code.** A stale helper name in
      `server/main.ts` survived the rebase and only failed at runtime (since
      fixed). The `server-typechecks` branch would catch this.
- [ ] **No tests** for `server/push.ts` or the client sync logic.

## Nice to have

- [ ] Send turn and poke pushes with `urgency: 'high'` so phones in battery
      saver deliver them promptly.
- [ ] Add a maskable icon to the manifest (Android).
- [ ] `notificationclick` in `src/sw.ts`: `client.navigate()` throws for
      clients the service worker doesn't control yet; fall back to
      `openWindow`.
- [ ] `/api/push/unsubscribe` doesn't require sign-in. That's acceptable
      because the endpoint URL is unguessable, but it could require auth.
