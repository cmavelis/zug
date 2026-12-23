/**
 * A local game against the bot on the practice page: plan a turn through the
 * board UI, let the bot answer, then use the history controls below the board.
 */
import {
  TURN_ONE_ORDERS,
  boardPieces,
  checkHistoryControlsAfterTurnOne,
  endTurnButton,
  expect,
  giveOrder,
  historyControls,
  pieceByID,
  test,
} from './helpers';

test('history controls step through a turn against the bot', async ({
  page,
}) => {
  await page.goto('/practice');
  // the easy bot answers fastest
  await page.getByRole('radio', { name: 'easy' }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(boardPieces(page)).toHaveCount(8);

  // nothing to step through before the first turn
  const history = historyControls(page);
  await expect(history.label).toHaveText('Current turn');
  for (const button of [
    history.prevTurn,
    history.back,
    history.replay,
    history.forward,
    history.current,
  ]) {
    await expect(button).toBeDisabled();
  }

  // the human sits in player 2's seat
  for (const { id, action, target } of TURN_ONE_ORDERS[1]) {
    await giveOrder(page, pieceByID(page, id), action, target);
  }
  await endTurnButton(page).click();

  await checkHistoryControlsAfterTurnOne(page);
  await expect(endTurnButton(page)).toBeDisabled();
});
