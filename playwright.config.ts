import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against the production build served by the real
 * server (server/main.ts), backed by a throwaway Postgres database.
 *
 *   npm run test:e2e              local run (builds, starts the server)
 *   BASE_URL=https://… npm run test:e2e:smoke   check a deployed site
 *
 * See e2e/README.md.
 */

const PORT = Number(process.env.E2E_PORT || 8077);
// set BASE_URL to test an already running server (e.g. a deploy)
const remoteBaseURL = process.env.BASE_URL;
const baseURL = remoteBaseURL || `http://localhost:${PORT}`;
// E2E_VIDEO=1 records every test, slowed down enough to follow
const recordVideo = Boolean(process.env.E2E_VIDEO);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  timeout: recordVideo ? 180_000 : 60_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(recordVideo && {
      video: { mode: 'on', size: { width: 1280, height: 720 } },
      launchOptions: { slowMo: 250 },
    }),
  },
  projects: [
    {
      name: 'desktop-chrome',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // closest CI can get to iOS Safari
      name: 'mobile-safari',
      use: { ...devices['iPhone 13'] },
    },
  ],
  webServer: remoteBaseURL
    ? undefined
    : {
        command: process.env.E2E_SKIP_BUILD
          ? 'npm start'
          : 'npm run build-only && npm start',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        stdout: 'ignore',
        stderr: 'pipe',
        env: {
          PORT: String(PORT),
          HOST_URL: baseURL,
          DATABASE_URL:
            process.env.E2E_DATABASE_URL || 'postgres://localhost:5432/zug-e2e',
          AUTH_SECRET: process.env.E2E_AUTH_SECRET || 'e2e-auth-secret',
          // set (even empty) so dotenv doesn't load real keys from .env:
          // no Clerk users, no Discord messages from test matches
          CLERK_SECRET_KEY: '',
          DISCORD_BOT_TOKEN: '',
          DATABASE_PRIVATE_URL: '',
        },
      },
});
