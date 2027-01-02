/**
 * Guests choose a display name, which must also reach matches they're in.
 * Settings waits for Clerk, which these tests block, so this calls the API as
 * the form does; the form is covered by GuestNameForm.test.ts. The name field
 * for joining a match doesn't need Clerk.
 */
import type { Page } from '@playwright/test';
import { boardPieces, expect, newPlayer, test } from './helpers';

const GUEST_KEY = 'zug-guest-user';

const rename = async (page: Page, name: string) => {
  const guest = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    GUEST_KEY,
  );
  const response = await page.request.put('/api/guest/name', {
    headers: { Authorization: `Bearer ${guest.token}` },
    data: { name },
  });
  if (response.ok()) {
    const { userID } = await response.json();
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
      GUEST_KEY,
      JSON.stringify({ ...guest, id: userID }),
    ] as const);
  }
  return { status: response.status(), body: await response.text() };
};

const ownName = (page: Page) => page.locator('.player.you .name');

test('a guest renames themselves and keeps their seat', async ({
  page,
  browser,
  contextOptions,
}) => {
  // unique per run and project: the test database is kept between runs
  const name = `e2e-${Date.now().toString(36)}${test.info().parallelIndex}`;

  await page.goto('/');
  await page.getByRole('button', { name: 'Basic' }).click();
  await expect(page).toHaveURL(/\/match\/[\w-]+/);
  await expect(boardPieces(page)).toHaveCount(8);
  await expect(ownName(page)).toHaveText(/^guest\.[0-9a-f]{6}$/);
  const matchURL = page.url();
  const matchID = new URL(matchURL).pathname.split('/').pop()!;

  expect(await rename(page, 'f_u_c_k')).toEqual({
    status: 400,
    body: 'Please choose a different name',
  });
  expect(await rename(page, name.toUpperCase())).toEqual({
    status: 200,
    body: JSON.stringify({ userID: `guest.${name}` }),
  });

  // the opponent can't take that name when joining, so picks another
  const otherName = `${name}b`;
  const other = await newPlayer(browser, contextOptions);
  await other.page.goto(matchURL);
  const nameField = other.page.getByRole('textbox', { name: 'Display name' });
  const join = other.page.getByRole('button', { name: 'Join as guest' });
  await nameField.fill(name);
  await join.click();
  await expect(other.page.getByText('That name is taken')).toBeVisible();
  await expect(nameField).toHaveValue(name);
  await nameField.fill(otherName);
  await join.click();
  await expect(ownName(other.page)).toHaveText(`guest.${otherName}`);

  // without this browser's match token, the server has to recognise the
  // renamed guest as the seat's owner to give it back
  await page.evaluate((id) => localStorage.removeItem(id), matchID);
  // (new tabs, as reloading aborts requests, which WebKit reports as errors)
  const reopened = await page.context().newPage();
  await reopened.goto(matchURL);
  await expect(ownName(reopened)).toHaveText(`guest.${name}`);

  // the opponent sees the new name, and their own seat is untouched
  const otherReopened = await other.context.newPage();
  await otherReopened.goto(matchURL);
  await expect(
    otherReopened.getByTitle(`guest.${name}`, { exact: true }),
  ).toBeVisible();
  await expect(ownName(otherReopened)).toHaveText(`guest.${otherName}`);

  await other.context.close();
  other.assertNoErrors();
});
