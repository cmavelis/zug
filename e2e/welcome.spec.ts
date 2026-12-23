import { expect, test } from './helpers';

test.use({
  firstVisit: true,
  // these tests load the site repeatedly; once the service worker controls the
  // page, WebKit requests can get past the Clerk block in helpers.ts
  serviceWorkers: 'block',
});

test('a first visit shows the welcome page until it is dismissed @smoke', async ({
  page,
}) => {
  await page.goto('/');
  const welcome = page.getByRole('heading', { name: 'Welcome to zug' });
  await expect(welcome).toBeVisible();

  // not dismissed yet, so it comes back
  await page.goto('/');
  await expect(welcome).toBeVisible();

  await page.getByRole('link', { name: 'Go to matches' }).click();
  const lobby = page.getByRole('heading', { name: 'Matches Lobby' });
  await expect(lobby).toBeVisible();
  // leaving mid-request would log an error, so let the match list load
  await expect(page.locator('.matches-header .center-align')).toHaveText(
    /Last refreshed: \w/,
  );

  await page.goto('/');
  await expect(lobby).toBeVisible();
});

test('following another link also dismisses the welcome page', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Play a bot' }).click();
  await expect(page.getByRole('heading', { name: 'Practice' })).toBeVisible();

  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Matches Lobby' }),
  ).toBeVisible();
});
