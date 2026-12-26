import { expect, test } from './helpers';

test.use({
  firstVisit: true,
  // reloading while Clerk starts up cancels its requests, which WebKit reports
  // as an uncaught "Load failed"
  blockClerk: true,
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

  await page.getByRole('link', { name: 'Find a match' }).click();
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

test('small screens get a hint that the buttons are further down', async ({
  page,
}) => {
  // about what's left of a phone screen under the browser's bars
  await page.setViewportSize({ width: 375, height: 550 });
  await page.goto('/');
  const hint = page.getByRole('button', { name: 'Start playing' });
  const learn = page.getByRole('link', { name: 'Learn the game' });
  // a missing link would also count as not in the viewport
  await expect(learn).toBeVisible();
  await expect(learn).not.toBeInViewport();
  await hint.click();
  await expect(learn).toBeInViewport();
  await expect(hint).toBeHidden();
});
