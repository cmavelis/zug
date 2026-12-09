/**
 * The main flow, with two real players in separate browser sessions:
 * create a match from the lobby, the opponent joins from the link, both
 * plan a turn through the board UI, and the turn resolves on the server.
 */
import {
  type Action,
  boardPieces,
  endTurnButton,
  expect,
  giveOrder,
  newPlayer,
  pieceByID,
  test,
} from './helpers';
import { DEFAULT_ZUG_CONFIG } from '../src/game/zugzwang/config';

// Starting rows: player 1's pieces have IDs 0-3 at y=0, player 2's 4-7 at
// y=3. Each piece gets a different action; "forward" is +y for player 1.
const turnOneOrders: Record<
  0 | 1,
  { id: number; action: Action; target: { x: number; y: number } }[]
> = {
  0: [
    { id: 0, action: 'Move straight', target: { x: 0, y: 1 } },
    { id: 1, action: 'Move diagonal', target: { x: 2, y: 1 } },
    { id: 2, action: 'Push straight', target: { x: 3, y: 0 } },
    { id: 3, action: 'Push diagonal', target: { x: 2, y: 1 } },
  ],
  1: [
    { id: 4, action: 'Move straight', target: { x: 0, y: 2 } },
    { id: 5, action: 'Move diagonal', target: { x: 2, y: 2 } },
    { id: 6, action: 'Push straight', target: { x: 3, y: 3 } },
    { id: 7, action: 'Push diagonal', target: { x: 2, y: 2 } },
  ],
};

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
    for (const { id, action, target } of turnOneOrders[player]) {
      await giveOrder(page, pieceByID(page, id), action, target);
    }
    await expect(endTurnButton(page)).toBeEnabled();
  }

  await endTurnButton(playerOne).click();
  await expect(
    playerOne.getByText('Waiting for opponent to finish turn...'),
  ).toBeVisible();

  await endTurnButton(playerTwo).click();

  // turn 1 resolves; each player watches it, then plans turn 2
  for (const page of [playerOne, playerTwo]) {
    const go = page.getByRole('button', { name: 'GO!' });
    await expect(go).toBeVisible();
    await go.click();
    await expect(go).toBeHidden();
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
