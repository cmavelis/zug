/**
 * The main flow, with two real players in separate browser sessions:
 * create a match from the lobby, the opponent joins from the link, both
 * plan a turn through the board UI, and the turn resolves on the server.
 */
import {
  TURN_ONE_ORDERS,
  boardPieces,
  checkHistoryControlsAfterTurnOne,
  endTurnButton,
  expect,
  giveOrder,
  newPlayer,
  pieceByID,
  test,
} from './helpers';
import { DEFAULT_ZUG_CONFIG } from '../src/game/zugzwang/config';

test('two guests can create, join and play a turn', async ({
  page: playerOne,
  browser,
  contextOptions,
}) => {
  // player 1 creates a match from the lobby
  await playerOne.goto('/');
  await expect(
    playerOne.getByRole('heading', { name: 'Matches Lobby' }),
  ).toBeVisible();
  await playerOne.getByRole('button', { name: 'Basic' }).click();
  await expect(playerOne).toHaveURL(/\/match\/[\w-]+/);
  await expect(boardPieces(playerOne)).toHaveCount(8);
  await expect(endTurnButton(playerOne)).toBeDisabled();
  const matchURL = playerOne.url();

  // player 2 opens the link in their own browser and joins
  const two = await newPlayer(browser, contextOptions);
  const playerTwo = two.page;
  await playerTwo.goto(matchURL);
  await playerTwo.getByRole('button', { name: 'Join as guest' }).click();
  await expect(boardPieces(playerTwo)).toHaveCount(8);
  await expect(endTurnButton(playerTwo)).toBeVisible();

  // both players plan their turn
  for (const [player, page] of [
    [0, playerOne],
    [1, playerTwo],
  ] as const) {
    for (const { id, action, target } of TURN_ONE_ORDERS[player]) {
      await giveOrder(page, pieceByID(page, id), action, target);
    }
    await expect(endTurnButton(page)).toBeEnabled();
  }

  await endTurnButton(playerOne).click();
  await expect(
    playerOne.getByText('Waiting for opponent to finish turn...'),
  ).toBeVisible();

  await endTurnButton(playerTwo).click();

  // turn 1 resolves; each player watches it with the history controls,
  // whose highlighted replay button stands in for the old GO! button
  for (const page of [playerOne, playerTwo]) {
    await checkHistoryControlsAfterTurnOne(page);
    await expect(page.getByRole('button', { name: 'GO!' })).toHaveCount(0);
    await expect(endTurnButton(page)).toBeDisabled();

    await page.getByText('Show extras').click();
    await expect(page.getByText(/^\s*2\/2\s*$/)).toBeVisible();
  }

  await two.context.close();
  two.assertNoErrors();
});

test('a new match renders for a spectator @smoke', async ({
  page,
  request,
}) => {
  // unlisted, so smoke runs against a deploy don't fill up the lobby
  const response = await request.post('/games/zug/create', {
    data: {
      numPlayers: 2,
      unlisted: true,
      // what the lobby's "Basic" button sends
      setupData: { config: DEFAULT_ZUG_CONFIG },
    },
  });
  expect(response.ok()).toBeTruthy();
  const { matchID } = await response.json();

  await page.goto(`/match/${matchID}`);
  await expect(boardPieces(page)).toHaveCount(8);
  await expect(page.getByRole('button', { name: /^Join/ })).toBeVisible();
});
