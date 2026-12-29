import type { Page } from '@playwright/test';
import { boardPieces, expect, test } from './helpers';

test.use({
  firstVisit: true,
  // reloading while Clerk starts up cancels its requests, which WebKit reports
  // as an uncaught "Load failed"
  blockClerk: true,
  // these tests load the site repeatedly; once the service worker controls the
  // page, WebKit requests can get past the Clerk block in helpers.ts
  serviceWorkers: 'block',
});

const welcomeHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Welcome to zug' });

const expectLobby = async (page: Page) => {
  await expect(
    page.getByRole('heading', { name: 'Matches Lobby' }),
  ).toBeVisible();
  // leaving mid-request would log an error, so let the match list load
  await expect(page.locator('.matches-header .center-align')).toHaveText(
    /Last refreshed: \w/,
  );
};

test('the welcome page comes back until a match starts @smoke', async ({
  page,
}) => {
  await page.goto('/');
  await expect(welcomeHeading(page)).toBeVisible();

  // the lobby is reachable, and stays so while moving around the site
  await page.getByRole('link', { name: 'Find a match' }).click();
  await expectLobby(page);
  await page.getByRole('link', { name: 'About' }).click();
  await expect(page).toHaveURL('/about');
  await page.locator('nav a[href="/"]').click();
  await expectLobby(page);

  // no match started, so the next visit gets the welcome page again
  await page.goto('/');
  await expect(welcomeHeading(page)).toBeVisible();
});

test('starting a bot game dismisses the welcome page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Play a bot' }).click();
  await expect(page.getByRole('heading', { name: 'Practice' })).toBeVisible();

  // looking at the setup screen isn't starting a game
  await page.goto('/');
  await expect(welcomeHeading(page)).toBeVisible();

  await page.getByRole('link', { name: 'Play a bot' }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(boardPieces(page)).toHaveCount(8);
  await page.goto('/');
  await expectLobby(page);

  // still there for anyone who wants it
  await page.goto('/welcome');
  await expect(welcomeHeading(page)).toBeVisible();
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
