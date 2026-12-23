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
  historyControls,
  historyStepCount,
  pieceLocator,
  placePiece,
  test,
} from './helpers';
import type { Locator, Page } from '@playwright/test';
import { REPLAY_SPEEDS } from '../src/composables/useReplaySpeed';

/** The board square (x, y) under the middle of a piece. */
const squareOf = async (page: Page, piece: Locator) => {
  const box = await piece.boundingBox();
  const board = await page.locator('.board-square').first().boundingBox();
  if (!box || !board) return null;
  return {
    x: Math.floor((box.x + box.width / 2 - board.x) / board.width),
    y: Math.floor((box.y + box.height / 2 - board.y) / board.height),
  };
};

/**
 * A tutorial is a single turn that ends the game. The history bar below the
 * board steps back through that turn and replays it, ending on the scoring
 * frame. However the turn ends (on the board or by "Show solution"), it is
 * replayed at once.
 */
const checkFinalTurnHistory = async (page: Page) => {
  const history = historyControls(page);
  await history.label.scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Animate turn' })).toHaveCount(
    0,
  );

  // the automatic replay counts as watching the final turn
  await expect(history.label).toHaveText('End of game', { timeout: 20_000 });
  await expect(history.replay).not.toHaveClass(/unseen/);
  await expect(history.forward).toBeDisabled();

  await history.prevTurn.click();
  await expect(history.label).toHaveText(/^Turn 1, step 1\/\d+$/);
  await expect(history.prevTurn).toBeDisabled();
  const steps = await historyStepCount(page);
  await history.forward.click();
  await expect(history.label).toHaveText(`Turn 1, step 2/${steps}`);

  await history.replay.click();
  await expect(history.label).toHaveText('End of game', {
    timeout: steps * REPLAY_SPEEDS.fast + 10_000,
  });

  // the game is over: the board shows the score but takes no more input
  await page.locator('.board-square').first().hover({ force: true });
  await expect(
    page.locator('.halo-shadow, .halo-box, .hoveredCell'),
  ).toHaveCount(0);
  await expect(page.locator('button:has(.pi-undo)')).toBeDisabled();
};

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
    await checkFinalTurnHistory(page);
  });

  test('a turn that scores nothing still ends on its final board', async ({
    page,
  }) => {
    // Pieces act in priority order, so piece 4 goes last: it pushes piece 3
    // into the corner. No piece reaches the far row, so no one scores, and
    // the end of the game must still show that last push.
    await giveOrder(page, pieceLocator(page, 1, 4), 'Push diagonal', {
      x: 2,
      y: 2,
    });
    await giveOrder(page, pieceLocator(page, 1, 3), 'Push straight', {
      x: 2,
      y: 3,
    });
    await giveOrder(page, pieceLocator(page, 1, 2), 'Move straight', {
      x: 3,
      y: 2,
    });
    await placePiece(page, 1, { x: 0, y: 3 });
    await endTurnButton(page).click();
    await expect(page.getByText('You scored 0. Try again!')).toBeVisible();

    await expect(historyControls(page).label).toHaveText('End of game', {
      timeout: 20_000,
    });
    await expect(boardPieces(page)).toHaveCount(4);
    await expect
      .poll(() => squareOf(page, pieceLocator(page, 1, 3)))
      .toEqual({ x: 3, y: 3 });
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
    await checkFinalTurnHistory(page);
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
    await checkFinalTurnHistory(page);
  });

  test('"Show solution" plays the solution', async ({ page }) => {
    await page.getByRole('button', { name: 'Show solution' }).click();
    await expect(page.getByText(/Nice block\./)).toBeVisible();
    await checkFinalTurnHistory(page);
  });
});
