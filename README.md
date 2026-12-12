# zug

## Testing flags

- ?player=3 (or greater) to control both players, turn off rules
- ?empty=1 (anything truthy) to start with empty board

## Project Setup

```sh
npm install
```

### Compile and Hot-Reload for Development (using in-memory server)

```sh
npm run dev
```

### Develop using local server

```sh
npm run build && npm run server:dev
```

Or this, if working on UI:

```sh
npm run server:prod & npm run dev 
```

### Run Unit Tests with [Vitest](https://vitest.dev/)

```sh
npm run test:unit
```

### Run End-to-End Tests with Cypress

Interactive mode:
```sh
npm run cy:open
```

Headless mode (starts dev server automatically):
```sh
npm run test:e2e
```

### Push notifications (PWA)

The app is installable as a PWA and can send web push notifications for
"your turn", "match finished", and pokes (alongside the existing Discord DMs).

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

Push is in preview: the bell toggle (`NotificationToggle.vue`) isn't in the
nav yet. Users turn notifications on at `/settings`, reached from
**Notification settings** in the Clerk account menu (signed in) or the bell
next to **Sign in** (guests). On iOS this only works after adding the app to
the home screen.

#### Testing push

`/push-test` (linked from `/settings`) shows push support, permission,
service worker and server key status, and has buttons to create a guest,
enable notifications and send a test push to your own devices. It works on
desktop browsers against `localhost:8000` (`npm run build && npm run server:dev`).

iOS (16.4+) needs an HTTPS deployment and the app added to the home screen
(**Share → Add to Home Screen**) before push is available; open `/push-test`
from the installed app via **Notification settings**.

### Run in prod

```sh
npm start
```

### Lint with [ESLint](https://eslint.org/)

```sh
npm run lint
```
