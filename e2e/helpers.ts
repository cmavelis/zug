import {
  test as base,
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import {
  REPLAY_SPEEDS,
  REPLAY_SPEED_STORAGE_KEY,
} from '../src/composables/useReplaySpeed';

// same as WELCOME_STORAGE_KEY in src/composables/useWelcome.ts, which can't be
// imported here because it needs the app's path aliases
const WELCOME_STORAGE_KEY = 'zug-welcome-dismissed';

// testing a deploy: use the real Clerk; locally/CI there are no Clerk keys
export const isRemote = Boolean(process.env.BASE_URL);

const isClerkURL = (url: URL) => url.hostname.includes('clerk');

// errors that aren't the app's fault
const IGNORED_ERRORS = [
  /clerk/i,
  // the browser logs the aborted Clerk script request
  /Failed to load resource/i,
  // autoplay of the "your turn" sound is blocked until the user interacts
  /play\(\) failed|NotAllowedError/i,
];

/**
 * Block Clerk (always in local runs) and record uncaught errors and console errors.
 * Call `assertNoErrors()` at the end of a test; the `page` fixture below
 * does that automatically.
 */
export const instrumentContext = async (
  context: BrowserContext,
  { firstVisit = false, blockClerk = !isRemote } = {},
) => {
  if (blockClerk) {
    // the app then runs signed-out and uses guest accounts
    await context.route(
      (url) => isClerkURL(url),
      (route) => route.abort(),
    );
  }
  // replays at the slower default speeds would eat most of a test's time
  await context.addInitScript(
    ([key, speed]) => {
      try {
        localStorage.setItem(key, speed);
      } catch {
        // frames without storage (about:blank, sandboxed iframes)
      }
    },
    [REPLAY_SPEED_STORAGE_KEY, 'fast'] as const,
  );
  if (!firstVisit) {
    // go straight to the lobby rather than the welcome page
    await context.addInitScript((key) => {
      try {
        localStorage.setItem(key, 'yes');
      } catch {
        // frames without storage
      }
    }, WELCOME_STORAGE_KEY);
  }
  const errors: string[] = [];
  const watchPage = (page: Page) => {
    page.on('pageerror', (error) => {
      errors.push(`uncaught: ${error.message}`);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
    });
  };
  context.pages().forEach(watchPage);
  context.on('page', watchPage);

  return {
    assertNoErrors: () => {
      const unexpected = errors.filter(
        (e) => !IGNORED_ERRORS.some((pattern) => pattern.test(e)),
      );
      expect(unexpected, 'errors in the browser').toEqual([]);
    },
  };
};

export const test = base.extend<{
  firstVisit: boolean;
  blockClerk: boolean;
  errorCheck: void;
}>({
  // true: the browser hasn't dismissed the welcome page
  firstVisit: [false, { option: true }],
  // true: block Clerk even when testing a deploy
  blockClerk: [!isRemote, { option: true }],
  errorCheck: [
    async ({ context, firstVisit, blockClerk }, use) => {
      const { assertNoErrors } = await instrumentContext(context, {
        firstVisit,
        blockClerk,
      });
      await use();
      assertNoErrors();
    },
    { auto: true },
  ],
});

export { expect };

/** A second browser session, e.g. for the other player. */
export const newPlayer = async (browser: Browser, contextOptions = {}) => {
  const context = await browser.newContext(contextOptions);
  const { assertNoErrors } = await instrumentContext(context);
  const page = await context.newPage();
  return { context, page, assertNoErrors };
};

// --- board -----------------------------------------------------------------

const BOARD_WIDTH = 4;

export type Owner = 0 | 1;

export const pieceLocator = (page: Page, owner: Owner, priority: number) =>
  page.locator('[data-zug-piece-id]').filter({
    has: page.locator(
      `.${owner === 0 ? 'player-one-piece' : 'player-two-piece'}`,
      { hasText: new RegExp(`^\\s*${priority}\\s*$`) },
    ),
  });

export const pieceByID = (page: Page, id: number) =>
  page.locator(`[data-zug-piece-id="${id}"]`);

export const boardPieces = (page: Page) =>
  page.locator('.board-container [data-zug-piece-id]');

/**
 * Click a board square by coordinates, the way a user would: whatever is on
 * top (a piece, the square) gets the click.
 */
export const clickSquare = async (page: Page, x: number, y: number) => {
  const square = page.locator('.board-square').nth(y * BOARD_WIDTH + x);
  // mouse clicks don't scroll, unlike locator clicks
  await square.scrollIntoViewIfNeeded();
  const box = await square.boundingBox();
  if (!box) throw new Error(`square ${x},${y} is not on screen`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

export type Action =
  | 'Move straight'
  | 'Push straight'
  | 'Move diagonal'
  | 'Push diagonal';

/** Select a piece, choose an action from its menu, then click the target. */
export const giveOrder = async (
  page: Page,
  piece: ReturnType<typeof pieceLocator>,
  action: Action,
  target: { x: number; y: number },
) => {
  // keep the whole board (and the menu above a piece) on small screens
  await page.locator('.board-with-controls').scrollIntoViewIfNeeded();
  await piece.click();
  await clickMenuAction(page, action);
  await clickSquare(page, target.x, target.y);
};

/** Wait until the selected piece's action menu has fanned out. */
export const waitForActionMenu = async (page: Page) => {
  const menu = page.locator('.p-speeddial-opened');
  await expect(menu).toHaveCount(1);
  await menu.evaluate((el) =>
    Promise.all(
      [...el.querySelectorAll('.p-speeddial-item')]
        .flatMap((item) => item.getAnimations())
        .map((a) => a.finished),
    ),
  );
  return menu;
};

/**
 * Click an action in the selected piece's menu. The menu fans out with an
 * animation and an action can end up over a neighbouring element, so click
 * where it is once it has settled, as a person would, rather than via the
 * element (Playwright's click retries close the menu).
 */
export const clickMenuAction = async (page: Page, action: Action) => {
  const menu = await waitForActionMenu(page);
  const menuItem = menu.locator(`a[role="menuitem"][aria-label="${action}"]`);
  const box = await menuItem.boundingBox();
  if (!box) throw new Error(`"${action}" is not on screen`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

/** Choose a piece to place from the side buttons, then click the square. */
export const placePiece = async (
  page: Page,
  priority: number,
  target: { x: number; y: number },
) => {
  await page
    .locator('.place-button-group')
    .getByRole('button', { name: String(priority), exact: true })
    .click();
  await clickSquare(page, target.x, target.y);
};

// --- turn one ------------------------------------------------------------------

// Turn 1 orders from the starting board, used by the match and practice
// specs. Starting rows: player 1's pieces have IDs 0-3 at y=0, player 2's 4-7 at
// y=3. Each piece gets a different action; "forward" is +y for player 1.
export const TURN_ONE_ORDERS: Record<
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

export const endTurnButton = (page: Page) =>
  page.getByRole('button', { name: 'END TURN' });

// --- history controls (below the board) --------------------------------------

export const historyControls = (page: Page) => {
  const root = page.locator('.history-controls');
  return {
    label: root.locator('.history-label'),
    prevTurn: root.getByRole('button', { name: 'Prev turn', exact: true }),
    back: root.getByRole('button', { name: 'Step back', exact: true }),
    forward: root.getByRole('button', { name: 'Step forward', exact: true }),
    replay: root.getByRole('button', { name: 'Replay', exact: true }),
    current: root.getByRole('button', { name: 'Current', exact: true }),
  };
};

/** The number of steps in the turn shown, read from "Turn n, step x/y". */
export const historyStepCount = async (page: Page) => {
  const text = await historyControls(page).label.textContent();
  const match = text?.match(/step \d+\/(\d+)/);
  if (!match) throw new Error(`no step count in "${text}"`);
  return Number(match[1]);
};

/**
 * After turn 1 resolves, step through it with the history controls, replay
 * it, and jump back to the turn being planned. The practice page and a
 * regular match share these controls, so both should pass the same way.
 */
export const checkHistoryControlsAfterTurnOne = async (page: Page) => {
  const history = historyControls(page);
  await history.label.scrollIntoViewIfNeeded();

  // a resolved turn waits at its first step, replay highlighted until watched
  await expect(history.label).toHaveText(/^Turn 1, step 1\/\d+$/);
  await expect(history.replay).toHaveClass(/unseen/);
  await expect(history.back).toBeDisabled();
  await expect(history.prevTurn).toBeDisabled();
  await expect(history.current).toBeEnabled();
  const steps = await historyStepCount(page);

  await history.forward.click();
  await expect(history.label).toHaveText(`Turn 1, step 2/${steps}`);
  await history.back.click();
  await expect(history.label).toHaveText(`Turn 1, step 1/${steps}`);

  // the replay plays the turn through (at the fast speed every test context
  // is given) to the turn being planned
  await history.replay.click();
  await expect(history.label).toHaveText('Current turn', {
    timeout: steps * REPLAY_SPEEDS.fast + 10_000,
  });
  await expect(history.replay).not.toHaveClass(/unseen/);
  await expect(history.forward).toBeDisabled();
  await expect(history.current).toBeDisabled();

  // back from the current turn lands on the last turn's final step
  await history.back.click();
  await expect(history.label).toHaveText(`Turn 1, step ${steps}/${steps}`);
  await history.current.click();
  await expect(history.label).toHaveText('Current turn');

  // a turn back from the current turn lands on the last turn's first step
  await history.prevTurn.click();
  await expect(history.label).toHaveText(`Turn 1, step 1/${steps}`);
  await expect(history.prevTurn).toBeDisabled();
  await history.current.click();
  await expect(history.label).toHaveText('Current turn');
};
