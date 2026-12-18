server-specific packages:
- nodemon
- tsx

## Notification preferences

On the Settings page, users pick one channel for each kind of notification:

- **Every turn** (your move, match finished, pokes): App, Discord or Off
- **Daily digest**: App, Discord, Email or Off

A channel can only be picked once it works for that user. App needs notifications turned on on at least one device. Discord needs a Discord account connected through Clerk and a server shared with the bot, which can only message people who share a server with it. Email needs a verified address. Guests can only use App.

Users who never chose get their turn notifications in the app if they have turned it on on a device, otherwise on Discord if connected. Before, they got both.

Optional:

- `DISCORD_INVITE_URL`, an invite to the zug server, shown to people who need to join it

## Daily email digest

Email is off until these are set:

- `RESEND_API_KEY`
- `HOST_URL`, used for match and unsubscribe links. Mail comes from `notifications@` its domain (without `www.`), so verify that domain in Resend.

Optional:

- `EMAIL_FROM`, to send from another address, such as `zug <onboarding@resend.dev>` when `HOST_URL` is localhost
- `EMAIL_PROVIDER`, default `resend`. To add one, implement `EmailProvider` and register it in `server/email/index.ts`.
- `EMAIL_DIGEST_CRON`, a UTC schedule, default `0 0 20 * * *` (20:00 UTC)

Users turn the digest on from the Settings page, by choosing Email (or App or Discord) for the daily digest. The digest runs whenever `HOST_URL` is set; email additionally needs `RESEND_API_KEY`. "Send me a test email now" on that page sends your digest straight away, once a minute at most, and doesn't count as that day's email. Without a signed-in account, `npm run email:test -- you@example.com` sends a sample digest from the command line. Run the email tests with `npm run test:server`.
