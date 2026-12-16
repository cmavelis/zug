server-specific packages:
- nodemon
- tsx

## Daily email digest

Email is off until these are set:

- `RESEND_API_KEY`
- `HOST_URL`, used for match and unsubscribe links. Mail comes from `notifications@` its domain (without `www.`), so verify that domain in Resend.

Optional:

- `EMAIL_FROM`, to send from another address, such as `zug <onboarding@resend.dev>` when `HOST_URL` is localhost
- `EMAIL_PROVIDER`, default `resend`. To add one, implement `EmailProvider` and register it in `server/email/index.ts`.
- `EMAIL_DIGEST_CRON`, a UTC schedule, default `0 0 20 * * *` (20:00 UTC)

Users turn the digest on from the Settings page. Run the email tests with `npm run test:server`.
