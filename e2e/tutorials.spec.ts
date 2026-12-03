/**
 * The tutorials run entirely in the browser (local game client), so these
 * exercise the board UI end to end: selecting pieces, the action menu,
 * targeting squares, placing pieces and ending the turn.
 */
import {
  boardPieces,
  endTurnButton,
  expect,
  giveOrder,
  pieceLocator,
  placePiece,
  test,
} from './helpers';

test.describe('Tutorial 1', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tutorial/1');
    await expect(boardPieces(page)).toHaveCount(3);
  });

  test('can be solved by playing the moves on the board @smoke', async ({
    page,
  }) => {
    await expect(endTurnButton(page)).toBeDisabled();

    // solution: b2pNW, b3mN, b4pS, b1r1 (player 2 moves up the board)
    await giveOrder(page, pieceLocator(page, 1, 2), 'Push diagonal', {
      x: 2,
      y: 2,
    });
    await giveOrder(page, pieceLocator(page, 1, 3), 'Move straight', {
      x: 2,
      y: 1,
    });
    await giveOrder(page, pieceLocator(page, 1, 4), 'Push straight', {
      x: 1,
      y: 2,
    });
    await placePiece(page, 1, { x: 0, y: 3 });

    await expect(endTurnButton(page)).toBeEnabled();
    await endTurnButton(page).click();

    await expect(page.getByText('You scored 2. Nicely done!')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Reset tutorial' }),
    ).toBeEnabled();
  });

  test('says why the turn cannot end yet', async ({ page }) => {
    await giveOrder(page, pieceLocator(page, 1, 3), 'Move straight', {
      x: 2,
      y: 1,
    });
    await page.keyboard.press('3'); // END TURN shortcut
    await expect(
      page.getByText('All your pieces must take action'),
    ).toBeVisible();
  });

  test('"Show solution" plays the solution', async ({ page }) => {
    await page.getByRole('button', { name: 'Show solution' }).click();
    await expect(page.getByText('You scored 2. Nicely done!')).toBeVisible();
  });
});

test.describe('Tutorial 2', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tutorial/2');
    await expect(boardPieces(page)).toHaveCount(6);
  });

  test('can be solved by playing the moves on the board @smoke', async ({
    page,
  }) => {
    // solution: a2mSW, a3pSW, a4mS, a5pS (player 1 moves down the board)
    await giveOrder(page, pieceLocator(page, 0, 2), 'Move diagonal', {
      x: 1,
      y: 1,
    });
    await giveOrder(page, pieceLocator(page, 0, 3), 'Push diagonal', {
      x: 2,
      y: 1,
    });
    await giveOrder(page, pieceLocator(page, 0, 4), 'Move straight', {
      x: 0,
      y: 3,
    });
    await giveOrder(page, pieceLocator(page, 0, 5), 'Push straight', {
      x: 0,
      y: 2,
    });

    await endTurnButton(page).click();
    await expect(page.getByText(/The opponent scored 0\./)).toBeVisible();
    await expect(page.getByText(/Nice block\./)).toBeVisible();
  });

  test('"Show solution" plays the solution', async ({ page }) => {
    await page.getByRole('button', { name: 'Show solution' }).click();
    await expect(page.getByText(/Nice block\./)).toBeVisible();
  });
});
