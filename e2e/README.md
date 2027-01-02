# End-to-end tests

Playwright tests against the production build served by the real server
(`server/main.ts`), on desktop Chrome and a mobile Safari (WebKit) viewport.

| Spec                | Covers                                                                |
| ------------------- | --------------------------------------------------------------------- |
| `match.spec.ts`     | Two guests create, join and play a turn; a spectator steps through it |
| `guestName.spec.ts` | A guest renames themselves and keeps their seat in a match              |
| `practice.spec.ts`  | A turn against the bot, then the history controls below the board     |
| `tutorials.spec.ts` | Tutorials 1 and 2 solved by clicking through the board UI             |
| `pages.spec.ts`     | Lobby, How To Play, About load                                        |
| `welcome.spec.ts`   | First visits get the welcome page until a match or bot game starts    |

Every test fails on an uncaught error or `console.error` in the browser (see
`IGNORED_ERRORS` in `helpers.ts` for the exceptions). Clerk is blocked, so the
app runs signed out and players are guests. Every browser context starts with
the replay speed set to Fast, so watching a replay doesn't use up the test's
time, and with the welcome page dismissed (unless a spec sets `firstVisit`);
`instrumentContext` in `helpers.ts` sets both.

Component-level render tests for the board live next to it, in
`src/components/BoardComponent.test.ts` (`npm test`).

## Running locally

Needs a Postgres database. By default the tests use
`postgres://localhost:5432/zug-e2e` (`createdb zug-e2e`); set
`E2E_DATABASE_URL` to use another. The server runs on port 8077
(`E2E_PORT`), with its own auth secret and no Clerk or Discord keys.

```sh
npm run test:e2e                 # build, start the server, run everything
E2E_SKIP_BUILD=1 npm run test:e2e   # reuse the last build in dist/
npm run test:e2e:ui              # Playwright's UI mode
npx playwright test match --project=desktop-chrome --headed
E2E_VIDEO=1 npx playwright test practice --project=desktop-chrome
```

`E2E_VIDEO=1` records every test (slowed down to follow along) to
`test-results/<test>/video.webm`.

When bumping `@playwright/test`, update the image tag in
`.github/workflows/*.yml` to match.

## Checking a deploy

Tests tagged `@smoke` only read pages and create an unlisted match (cleaned up
after 7 days), so they're safe to run against a deployed site:

```sh
BASE_URL=https://zug-dev.up.railway.app npm run test:e2e:smoke
```

The **Deploy smoke test** workflow runs them when GitHub receives a successful
deployment status, and can be run by hand with a URL. Railway's deployment
status only links to its dashboard, so the workflow builds the site URL from the
environment name: `zug / <env>` is tested at `https://zug-<env>.up.railway.app`
(e.g. `zug-dev`, `zug-zug-pr-207`), except production, which is tested at
the `PRODUCTION_URL` repository secret. Production runs don't upload a report, since
it would show that address; run the tests locally to debug a failure. If Railway domains change, update that step.
