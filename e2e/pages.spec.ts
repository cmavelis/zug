import { expect, test } from './helpers';

test.describe('pages load @smoke', () => {
  test('lobby', async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Matches Lobby' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Basic' })).toBeVisible();
  });

  test('how to play', async ({ page }) => {
    await page.goto('/how-to-play');
    await expect(
      page.getByRole('heading', { name: 'How To Play' }),
    ).toBeVisible();
  });

  test('about', async ({ page }) => {
    await page.goto('/about');
    await expect(page.getByRole('heading', { name: 'zug' })).toBeVisible();
  });
});
