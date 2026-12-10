import { test, expect, describe } from 'vitest';
import {
  arrangeOrderPairs,
  canPushWithConfig,
  createOrderArrayCompareFn,
  orderResolver,
} from '@/game/orders';
import {
  makeTestGame,
  makeTestOrder,
  makeTestPiece,
  resolveFromNotation,
} from '@/game/test-utils';
import { type PushRestrictionsConfig } from '@/game/zugzwang/config';

const piecePriority3 = makeTestPiece({ id: 0, priority: 3 });
const piecePriority1 = makeTestPiece({ id: 1, priority: 1 });

const piecePriority3Order = makeTestOrder({ sourcePieceId: 0 });
const piecePriority1Order = makeTestOrder({ sourcePieceId: 1 });
const piece1OrderPriority4 = makeTestOrder({ sourcePieceId: 1, priority: 4 });
const piecePlaceOrder = makeTestOrder({
  type: 'place',
  sourcePieceId: -1,
});
const priority1PlaceOrder = makeTestOrder({
  type: 'place',
  sourcePieceId: -1,
  newPiecePriority: 1,
});
const priority3PlaceOrder = makeTestOrder({
  type: 'place',
  sourcePieceId: -1,
  newPiecePriority: 3,
});
const priority6PlaceOrder = makeTestOrder({
  type: 'place',
  sourcePieceId: -1,
  newPiecePriority: 6,
});

const G = makeTestGame({ pieces: [piecePriority3, piecePriority1] });
const orders = [piecePriority3Order, piecePriority1Order];
const ordersP2 = [piece1OrderPriority4, piecePriority1Order];

test('sort orders, different piece priorities', () => {
  const unsortedOrders = [piecePriority3Order, piecePriority1Order];
  const sortedOrders = unsortedOrders
    .slice()
    .sort(createOrderArrayCompareFn(G));

  expect(sortedOrders).toEqual([piecePriority1Order, piecePriority3Order]);
});

test('sort orders, same piece priorities', () => {
  const unsortedOrders = [piece1OrderPriority4, piecePriority1Order];
  const sortedOrders = unsortedOrders
    .slice()
    .sort(createOrderArrayCompareFn(G));

  expect(sortedOrders).toEqual([piecePriority1Order, piece1OrderPriority4]);
});

test('arrange order pairs, basic (new method)', () => {
  const sortedOrderPairs = arrangeOrderPairs(G, orders, ordersP2);
  expect(sortedOrderPairs).toEqual([
    [piecePriority1Order, piecePriority1Order],
    [null, piece1OrderPriority4],
    [piecePriority3Order, null],
  ]);
});

test('arrange order pairs, with place actions', () => {
  const sortedOrderPairs = arrangeOrderPairs(
    G,
    [piecePlaceOrder, piecePlaceOrder].concat(orders),
    [piecePlaceOrder].concat(ordersP2),
  );
  expect(sortedOrderPairs).toEqual([
    [piecePriority1Order, piecePriority1Order],
    [null, piece1OrderPriority4],
    [piecePriority3Order, null],
    [piecePlaceOrder, piecePlaceOrder],
    [piecePlaceOrder, null],
  ]);
});

test('arrange order pairs, with prioritized place actions', () => {
  const sortedOrderPairs = arrangeOrderPairs(
    G,
    [priority6PlaceOrder, priority1PlaceOrder, priority3PlaceOrder].concat(
      orders,
    ),
    [priority6PlaceOrder].concat(ordersP2),
  );
  expect(sortedOrderPairs).toEqual([
    [piecePriority1Order, piecePriority1Order],
    [null, piece1OrderPriority4],
    [priority1PlaceOrder, null],
    [piecePriority3Order, null],
    [priority3PlaceOrder, null],
    [priority6PlaceOrder, priority6PlaceOrder],
  ]);
});

test.each([
  [{}, 1, 1, true],
  [{ add: 1 }, 1, 3, false],
  [{ add: 2 }, 1, 3, true],
  [{ multiply: 2 }, 1, 3, false],
  [{ multiply: 2 }, 2, 3, true],
  [{ multiply: 2, add: 1 }, 1, 4, false],
  [{ multiply: 2, add: 1 }, 2, 5, true],
])(
  'canPushWithConfig(%s, %i, %i) -> %s',
  // @ts-ignore
  (a: PushRestrictionsConfig, b, c, expected) => {
    expect(
      canPushWithConfig(
        a,
        makeTestPiece({ priority: b }),
        makeTestPiece({ priority: c }),
      ),
    ).toBe(expected);
  },
);

test('diagonal move blocked when target space remains occupied', () => {
  // Setup a game state with two pieces
  // Piece 1 at (1,1) will try to move diagonally to (2,2)
  // Piece 2 at (2,2) will NOT move (no order)
  // The diagonal move should be blocked

  const piece1 = makeTestPiece({
    id: 1,
    position: { x: 1, y: 1 },
    owner: 0,
    priority: 1,
  });
  const piece2 = makeTestPiece({
    id: 2,
    position: { x: 2, y: 2 },
    owner: 1,
    priority: 2,
  });

  // Initialize cells array to match pieces
  const cells = new Array(16).fill(null); // 4x4 board
  cells[5] = 1; // piece 1 at (1,1) -> index 5
  cells[10] = 2; // piece 2 at (2,2) -> index 10

  const diagonalMoveOrder = makeTestOrder({
    type: 'move-diagonal',
    sourcePieceId: 1,
    toTarget: { x: 1, y: 1 }, // move from (1,1) to (2,2)
    owner: 0,
  });

  const G = makeTestGame({
    pieces: [piece1, piece2],
    cells: cells,
    orders: {
      0: [diagonalMoveOrder],
      1: [], // No orders for player 1, so piece 2 doesn't move
    },
  });

  // Test that the orderResolver blocks the diagonal move
  const resultG = orderResolver({ G });

  // After resolution:
  // - Piece 1 should remain at (1,1) because the move was blocked
  // - Piece 2 should remain at (2,2)
  const finalPiece1 = resultG.pieces.find((p) => p.id === 1);
  const finalPiece2 = resultG.pieces.find((p) => p.id === 2);

  expect(finalPiece1?.position).toEqual({ x: 1, y: 1 });
  expect(finalPiece2?.position).toEqual({ x: 2, y: 2 });
});

test('diagonal move into space that piece is moving out of', () => {
  // Setup a game state with two pieces
  // Piece 1 at (1,1) will move diagonally to (2,2)
  // Piece 2 at (2,2) will move straight to (2,1)
  // Both moves should succeed because piece 2 moves out first

  const piece1 = makeTestPiece({
    id: 1,
    position: { x: 1, y: 1 },
    owner: 0,
    priority: 3, // moves second
  });
  const piece2 = makeTestPiece({
    id: 2,
    position: { x: 2, y: 2 },
    owner: 1,
    priority: 1, // moves first
  });

  // Initialize cells array to match pieces
  const cells = new Array(16).fill(null); // 4x4 board
  cells[5] = 1; // piece 1 at (1,1) -> index 5
  cells[10] = 2; // piece 2 at (2,2) -> index 10

  const diagonalMoveOrder = makeTestOrder({
    type: 'move-diagonal',
    sourcePieceId: 1,
    toTarget: { x: 1, y: 1 }, // move from (1,1) to (2,2)
    owner: 0,
  });

  const straightMoveOrder = makeTestOrder({
    type: 'move-straight',
    sourcePieceId: 2,
    toTarget: { x: 0, y: -1 }, // move from (2,2) to (2,1) - backward for owner 1
    owner: 1,
  });

  const G = makeTestGame({
    pieces: [piece1, piece2],
    cells: cells,
    orders: {
      0: [diagonalMoveOrder],
      1: [straightMoveOrder],
    },
  });

  // Test that the orderResolver processes both moves successfully
  const resultG = orderResolver({ G });

  // After resolution:
  // - Piece 1 should be at (2,2)
  // - Piece 2 should be at (2,1)
  const finalPiece1 = resultG.pieces.find((p) => p.id === 1);
  const finalPiece2 = resultG.pieces.find((p) => p.id === 2);

  expect(finalPiece1?.position).toEqual({ x: 2, y: 2 });
  expect(finalPiece2?.position).toEqual({ x: 2, y: 1 });
});

test('diagonal move blocked when another piece moves into the same space', () => {
  // Setup a game state with two pieces
  // Piece 1 at (1,1) will try to move diagonally to (2,2) with priority 3
  // Piece 2 at (3,3) will move diagonally to (2,2) with priority 1 (higher priority)
  // Piece 1's move should be blocked because Piece 2 is moving INTO (2,2)

  const piece1 = makeTestPiece({
    id: 1,
    position: { x: 1, y: 1 },
    owner: 0,
    priority: 3, // Lower priority so it moves second
  });
  const piece2 = makeTestPiece({
    id: 2,
    position: { x: 3, y: 3 },
    owner: 1,
    priority: 1, // Higher priority so it moves first
  });

  // Initialize cells array to match pieces
  const cells = new Array(16).fill(null); // 4x4 board
  cells[5] = 1; // piece 1 at (1,1) -> index 5
  cells[15] = 2; // piece 2 at (3,3) -> index 15

  const diagonalMoveOrder1 = makeTestOrder({
    type: 'move-diagonal',
    sourcePieceId: 1,
    toTarget: { x: 1, y: 1 }, // move from (1,1) to (2,2)
    owner: 0,
  });

  const diagonalMoveOrder2 = makeTestOrder({
    type: 'move-diagonal',
    sourcePieceId: 2,
    toTarget: { x: -1, y: -1 }, // move from (3,3) to (2,2)
    owner: 1,
  });

  const G = makeTestGame({
    pieces: [piece1, piece2],
    cells: cells,
    orders: {
      0: [diagonalMoveOrder1],
      1: [diagonalMoveOrder2],
    },
  });

  // Test that the orderResolver blocks piece 1's diagonal move
  const resultG = orderResolver({ G });

  // After resolution:
  // - Piece 1 should remain at (1,1) because the move was blocked
  // - Piece 2 should be at (2,2)
  const finalPiece1 = resultG.pieces.find((p) => p.id === 1);
  const finalPiece2 = resultG.pieces.find((p) => p.id === 2);

  expect(finalPiece1?.position).toEqual({ x: 1, y: 1 });
  expect(finalPiece2?.position).toEqual({ x: 2, y: 2 });
});

test('diagonal move blocked when another piece has not left target space', () => {
  // Piece 1 at (1,1) will try to move diagonally to (2,2) with priority 3
  // Piece 2 at (2,2) will already be in (2,2) but planning to move out

  const piece1 = makeTestPiece({
    id: 1,
    position: { x: 1, y: 1 },
    owner: 0,
    priority: 3, // Lower priority so it moves second
  });
  const piece2 = makeTestPiece({
    id: 2,
    position: { x: 2, y: 2 },
    owner: 1,
    priority: 4,
  });

  // Initialize cells array to match pieces
  const cells = new Array(16).fill(null); // 4x4 board
  cells[5] = 1; // piece 1 at (1,1) -> index 5
  cells[10] = 2; // piece 2 at (2,2) -> index 10

  const diagonalMoveOrder1 = makeTestOrder({
    type: 'move-diagonal',
    sourcePieceId: 1,
    toTarget: { x: 1, y: 1 }, // move from (1,1) to (2,2)
    owner: 0,
  });

  const order2 = makeTestOrder({
    type: 'move-straight',
    sourcePieceId: 2,
    toTarget: { x: 0, y: -1 },
    owner: 1,
  });

  const G = makeTestGame({
    pieces: [piece1, piece2],
    cells: cells,
    orders: {
      0: [diagonalMoveOrder1],
      1: [order2],
    },
  });

  // Test that the orderResolver blocks piece 1's diagonal move
  const resultG = orderResolver({ G });

  // After resolution:
  // - Piece 1 should remain at (1,1) because the move was blocked
  // - Piece 2 should be at (2,2)
  const finalPiece1 = resultG.pieces.find((p) => p.id === 1);
  const finalPiece2 = resultG.pieces.find((p) => p.id === 2);

  expect(finalPiece1?.position).toEqual({ x: 1, y: 1 });
  expect(finalPiece2?.position).toEqual({ x: 2, y: 1 });
});

test('diagonal move blocked when the occupant moves diagonally out in a LATER step', () => {
  // Found in a practice game: piece 1 (priority 3) moved diagonally into
  // piece 2's square because piece 2 also had a diagonal move -- but piece 2
  // (priority 4) only moves in a later step, so both were destroyed.
  const piece1 = makeTestPiece({
    id: 1,
    position: { x: 1, y: 1 },
    owner: 0,
    priority: 3,
  });
  const piece2 = makeTestPiece({
    id: 2,
    position: { x: 2, y: 2 },
    owner: 1,
    priority: 4,
  });
  const cells = new Array(16).fill(null);
  cells[5] = 1; // (1,1)
  cells[10] = 2; // (2,2)

  const G = makeTestGame({
    pieces: [piece1, piece2],
    cells,
    orders: {
      0: [
        makeTestOrder({
          type: 'move-diagonal',
          sourcePieceId: 1,
          toTarget: { x: 1, y: 1 }, // (1,1) -> (2,2)
          owner: 0,
        }),
      ],
      1: [
        makeTestOrder({
          type: 'move-diagonal',
          sourcePieceId: 2,
          toTarget: { x: 1, y: -1 }, // (2,2) -> (3,1)
          owner: 1,
        }),
      ],
    },
  });

  const resultG = orderResolver({ G });

  // piece 1 is blocked; piece 2 then moves away in its own step
  expect(resultG.pieces.find((p) => p.id === 1)?.position).toEqual({
    x: 1,
    y: 1,
  });
  expect(resultG.pieces.find((p) => p.id === 2)?.position).toEqual({
    x: 3,
    y: 1,
  });
});

test('diagonal move allowed when the occupant moves diagonally out in the SAME step', () => {
  const piece1 = makeTestPiece({
    id: 1,
    position: { x: 1, y: 1 },
    owner: 0,
    priority: 3,
  });
  const piece2 = makeTestPiece({
    id: 2,
    position: { x: 2, y: 2 },
    owner: 1,
    priority: 3,
  });
  const cells = new Array(16).fill(null);
  cells[5] = 1; // (1,1)
  cells[10] = 2; // (2,2)

  const G = makeTestGame({
    pieces: [piece1, piece2],
    cells,
    orders: {
      0: [
        makeTestOrder({
          type: 'move-diagonal',
          sourcePieceId: 1,
          toTarget: { x: 1, y: 1 }, // (1,1) -> (2,2)
          owner: 0,
        }),
      ],
      1: [
        makeTestOrder({
          type: 'move-diagonal',
          sourcePieceId: 2,
          toTarget: { x: 1, y: -1 }, // (2,2) -> (3,1)
          owner: 1,
        }),
      ],
    },
  });

  const resultG = orderResolver({ G });

  expect(resultG.pieces.find((p) => p.id === 1)?.position).toEqual({
    x: 2,
    y: 2,
  });
  expect(resultG.pieces.find((p) => p.id === 2)?.position).toEqual({
    x: 3,
    y: 1,
  });
});

test('diagonal move blocked when the occupant moved diagonally in an EARLIER step', () => {
  // Found in a practice game: piece 4 (priority 1) moved diagonally into
  // (1,2) earlier in the turn. When piece 6 (priority 4) later moved
  // diagonally into (1,2), piece 4's already-resolved diagonal move was
  // taken to mean it was leaving, so piece 6 moved in and both were destroyed.
  const piece4 = makeTestPiece({
    id: 4,
    position: { x: 0, y: 3 },
    owner: 1,
    priority: 1,
  });
  const piece6 = makeTestPiece({
    id: 6,
    position: { x: 2, y: 3 },
    owner: 1,
    priority: 4,
  });
  const cells = new Array(16).fill(null);
  cells[12] = 4; // (0,3)
  cells[14] = 6; // (2,3)

  const G = makeTestGame({
    pieces: [piece4, piece6],
    cells,
    orders: {
      0: [],
      1: [
        makeTestOrder({
          type: 'move-diagonal',
          sourcePieceId: 4,
          toTarget: { x: 1, y: -1 }, // (0,3) -> (1,2)
          owner: 1,
        }),
        makeTestOrder({
          type: 'move-diagonal',
          sourcePieceId: 6,
          toTarget: { x: -1, y: -1 }, // (2,3) -> (1,2), now occupied
          owner: 1,
        }),
      ],
    },
  });

  const resultG = orderResolver({ G });

  // piece 4 stays where it moved; piece 6 is blocked; nothing destroyed
  expect(resultG.pieces.find((p) => p.id === 4)?.position).toEqual({
    x: 1,
    y: 2,
  });
  expect(resultG.pieces.find((p) => p.id === 6)?.position).toEqual({
    x: 2,
    y: 3,
  });
});

describe('push-straight', () => {
  test.each([
    {
      name: 'can push one',
      board: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|a2|--|--|
      |--|--|--|--|
    `,
      orders: 'a1pE',
      expected: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|--|a2|--|
      |--|--|--|--|
    `,
    },
    {
      name: 'can push two in a row',
      board: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|a2|b2|--|
      |--|--|--|--|
    `,
      orders: 'a1pE',
      expected: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|--|a2|b2|
      |--|--|--|--|
    `,
    },
    {
      name: 'can push three in a row',
      board: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|a2|b2|b3|
      |--|--|--|--|
    `,
      orders: 'a1pE',
      expected: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|--|a2|b2|
      |--|--|--|--|
    `,
    },
  ])('$name', ({ board, orders, expected }) => {
    expect(resolveFromNotation(board, orders)).toEqualBoard(expected);
  });
});

describe('push-diagonal', () => {
  test.each([
    {
      name: 'can push one',
      board: `
      |--|--|--|--|
      |--|a2|--|--|
      |a1|--|--|--|
      |--|--|--|--|
    `,
      orders: 'a1pNE',
      expected: `
      |--|--|a2|--|
      |--|--|--|--|
      |a1|--|--|--|
      |--|--|--|--|
    `,
    },
    {
      name: 'can push two in a row',
      board: `
      |a1|--|--|--|
      |--|a2|--|--|
      |--|--|b2|--|
      |--|--|--|--|
    `,
      orders: 'a1pSE',
      expected: `
      |a1|--|--|--|
      |--|--|--|--|
      |--|--|a2|--|
      |--|--|--|b2|
    `,
    },
    {
      name: 'can push three in a row',
      board: `
      |a1|--|--|--|
      |--|a2|--|--|
      |--|--|b2|--|
      |--|--|--|b3|
    `,
      orders: 'a1pSE',
      expected: `
      |a1|--|--|--|
      |--|--|--|--|
      |--|--|a2|--|
      |--|--|--|b2|
    `,
    },
  ])('$name', ({ board, orders, expected }) => {
    expect(resolveFromNotation(board, orders)).toEqualBoard(expected);
  });
});

describe('tied non-orthogonal push-straight', () => {
  test.each([
    {
      name: 'will cancel if opposed, none between',
      board: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|b1|--|--|
      |--|--|--|--|
    `,
      orders: 'b1pW,a1pE',
      expected: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|b1|--|--|
      |--|--|--|--|
    `,
    },
    {
      name: 'will cancel if opposed, 1 between',
      board: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|a2|b1|--|
      |--|--|--|--|
    `,
      orders: 'b1pW,a1pE',
      expected: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|a2|b1|--|
      |--|--|--|--|
    `,
    },
    {
      name: 'will cancel if opposed, 2 between',
      board: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|a2|b2|b1|
      |--|--|--|--|
    `,
      orders: 'b1pW,a1pE',
      expected: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|a2|b2|b1|
      |--|--|--|--|
    `,
    },
    {
      name: 'will not cancel if opposed but not conflicting',
      board: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|a2|--|b1|
      |--|--|--|--|
    `,
      orders: 'b1pW,a1pE',
      expected: `
      |--|--|--|--|
      |--|--|--|--|
      |a1|--|a2|b1|
      |--|--|--|--|
    `,
    },
  ])('$name', ({ board, orders, expected }) => {
    expect(resolveFromNotation(board, orders)).toEqualBoard(expected);
  });
});

describe('tied orthogonal push-straight', () => {
  test.each([
    {
      name: 'can push into a square being pushed out of',
      board: `
      |--|--|--|--|
      |--|--|b1|--|
      |a1|a2|b2|--|
      |--|--|--|--|
    `,
      orders: 'b1pS,a1pE',
      expected: `
      |--|--|--|--|
      |--|--|b1|--|
      |a1|--|a2|--|
      |--|--|b2|--|
    `,
    },
    {
      name: 'will cancel if targeting same square',
      board: `
        |--|--|--|--|
        |a1|a2|--|--|
        |--|b1|--|--|
        |--|--|--|--|
      `,
      orders: 'b1pN,a1pE',
      expected: `
        |--|--|--|--|
        |a1|a2|--|--|
        |--|b1|--|--|
        |--|--|--|--|
      `,
    },

    {
      name: 'piece can be pushed into second chain',
      board: `
        |--|--|--|--|
        |a1|a2|b2|--|
        |--|--|--|b3|
        |--|--|--|b1|
      `,
      orders: 'b1pN,a1pE',
      expected: `
        |--|--|--|--|
        |a1|--|a2|b2|
        |--|--|--|--|
        |--|--|--|b1|
      `,
    },
    {
      name: 'piece can be pushed into second chain, p2',
      board: `
        |a1|a2|--|--|
        |--|--|a3|--|
        |--|--|b3|--|
        |--|--|b1|--|
      `,
      orders: 'b1pN,a1pE',
      expected: `
        |a1|--|a3|--|
        |--|--|b3|--|
        |--|--|--|--|
        |--|--|b1|--|
      `,
    },
    {
      name: 'piece can be pushed into second chain and continue, p1',
      board: `
        |--|--|--|--|
        |a1|a2|b2|a3|
        |--|--|--|b3|
        |--|--|--|b1|
      `,
      orders: 'b1pN,a1pE',
      expected: `
        |--|--|--|a3|
        |a1|--|a2|b2|
        |--|--|--|--|
        |--|--|--|b1|
      `,
    },
    {
      name: 'piece can be pushed into second chain and continue, p2',
      board: `
        |a1|a2|a4|--|
        |--|--|a3|--|
        |--|--|b3|--|
        |--|--|b1|--|
      `,
      orders: 'b1pN,a1pE',
      expected: `
        |a1|--|a3|a4|
        |--|--|b3|--|
        |--|--|--|--|
        |--|--|b1|--|
      `,
    },
    // {
    //   name: 'piece gets pushed diagonally (sum vectors)',
    //   board: `
    //     |--|--|--|--|
    //     |a1|a2|--|--|
    //     |--|b1|--|--|
    //     |--|--|--|--|
    //   `,
    //   orders: 'b1pN,a1pE',
    //   expected: `
    //     |--|--|a2|--|
    //     |a1|--|--|--|
    //     |--|b1|--|--|
    //     |--|--|--|--|
    //   `,
    // },
    // {
    //   name: 'piece gets pushed diagonally and chains',
    //   board: `
    //     |--|--|--|--|
    //     |--|--|a3|--|
    //     |a1|a2|--|--|
    //     |--|b1|--|--|
    //   `,
    //   orders: 'b1pN,a1pE',
    //   expected: `
    //     |--|--|--|a3|
    //     |--|--|a2|--|
    //     |a1|--|--|--|
    //     |--|b1|--|--|
    //   `,
    // },
    // {
    //   name: 'will cancel if chains try to push to same square',
    //   board: `
    //   |--|--|a1|--|
    //   |--|--|a2|--|
    //   |b1|b2|--|--|
    //   |--|--|--|--|
    // `,
    //   orders: 'a1pS,b1pE',
    //   expected: `
    //   |--|--|a1|--|
    //   |--|--|a2|--|
    //   |b1|b2|--|--|
    //   |--|--|--|--|
    // `,
    // },
  ])('$name', ({ board, orders, expected }) => {
    expect(resolveFromNotation(board, orders)).toEqualBoard(expected);
  });
});
