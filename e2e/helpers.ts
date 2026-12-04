import {
  test as base,
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';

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
 * Block Clerk (local runs) and record uncaught errors and console errors.
 * Call `assertNoErrors()` at the end of a test; the `page` fixture below
 * does that automatically.
 */
export const instrumentContext = async (context: BrowserContext) => {
  if (!isRemote) {
    // the app then runs signed-out and uses guest accounts
    await context.route(
      (url) => isClerkURL(url),
      (route) => route.abort(),
    );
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

export const test = base.extend<{ errorCheck: void }>({
  errorCheck: [
    async ({ context }, use) => {
      const { assertNoErrors } = await instrumentContext(context);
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

export const endTurnButton = (page: Page) =>
  page.getByRole('button', { name: 'END TURN' });
