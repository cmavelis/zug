import { describe, test, expect } from 'vitest';
import {
  getValidSquaresForOrder,
  isOrderTypeAvailable,
  isValidOrder,
} from '@/game/zugzwang/validators';
import type { Piece } from '@/game/pieces';
import type {
  AttackOrder,
  Orders,
  PlaceOrder,
  PushStraightOrder,
} from '@/game/orders';
import { cloneDeep } from 'lodash';
import { makeTestPiece } from '@/game/test-utils';

const testPiece: Piece = makeTestPiece({
  id: 0,
  position: { x: 2, y: 1 },
  owner: 1,
});

const testPiece2: Piece = makeTestPiece({
  id: 1,
  position: { x: 2, y: 1 },
  owner: 0,
});

const testAttack1: AttackOrder = {
  sourcePieceId: 0,
  toTarget: { x: 1, y: -1 },
  type: 'attack',
  owner: 0,
  priority: 1,
};

const testPushS1: PushStraightOrder = {
  sourcePieceId: 0,
  toTarget: { x: 1, y: 0 },
  type: 'push-straight',
  owner: 0,
  priority: 1,
};

const testPushS2: PushStraightOrder = {
  sourcePieceId: 0,
  toTarget: { x: 1, y: 1 },
  type: 'push-straight',
  owner: 0,
  priority: 1,
};

const testPlace0: PlaceOrder = {
  sourcePieceId: -1,
  toTarget: { x: 0, y: 0 },
  type: 'place',
  owner: 0,
  priority: 1,
};

const testPlace0Bad: PlaceOrder = cloneDeep(testPlace0);
testPlace0Bad.owner = 1;

const testPlace1: PlaceOrder = {
  sourcePieceId: -1,
  toTarget: { x: 3, y: 3 },
  type: 'place',
  owner: 1,
  priority: 1,
};
const testPlace1Bad: PlaceOrder = cloneDeep(testPlace1);
testPlace1Bad.owner = 0;

test('attackValidator valid', () => {
  expect(isValidOrder(testPiece.owner, testAttack1)).toEqual(true);
});

test('attackValidator invalid', () => {
  expect(isValidOrder(testPiece2.owner, testAttack1)).toEqual(false);
});

test('push straight valid', () => {
  expect(isValidOrder(testPiece.owner, testPushS1)).toEqual(true);
});

test('push straight invalid', () => {
  expect(isValidOrder(testPiece.owner, testPushS2)).toEqual(false);
});

test('player 0 place valid', () => {
  expect(isValidOrder(testPlace0.owner, testPlace0)).toEqual(true);
});
test('player 0 place invalid', () => {
  expect(isValidOrder(testPlace0Bad.owner, testPlace0Bad)).toEqual(false);
});
test('player 1 place valid', () => {
  expect(isValidOrder(testPlace1.owner, testPlace1)).toEqual(true);
});
test('player 1 place invalid', () => {
  expect(isValidOrder(testPlace1Bad.owner, testPlace1Bad)).toEqual(false);
});

test('getSquares for place order', () => {
  expect(
    getValidSquaresForOrder({
      playerID: 0,
      board: {
        x: 4,
        y: 4,
      },
      orderType: 'place',
    }),
  ).toEqual([
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 3, y: 0 },
  ]);
});

test('getSquares for place order, player 2', () => {
  expect(
    getValidSquaresForOrder({
      playerID: 1,
      board: {
        x: 4,
        y: 4,
      },
      orderType: 'place',
    }),
  ).toEqual([
    { x: 0, y: 3 },
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
  ]);
});

test('getSquares for move-diagonal order, player 1', () => {
  expect(
    getValidSquaresForOrder({
      origin: { x: 2, y: 2 },
      playerID: 0,
      board: {
        x: 4,
        y: 4,
      },
      orderType: 'move-diagonal',
    }),
  ).toEqual(
    expect.arrayContaining([
      { x: 1, y: 3 },
      { x: 3, y: 3 },
    ]),
  );
});

test('getSquares for move-diagonal order, player 2', () => {
  expect(
    getValidSquaresForOrder({
      origin: { x: 2, y: 2 },
      playerID: 1,
      board: {
        x: 4,
        y: 4,
      },
      orderType: 'move-diagonal',
    }),
  ).toEqual(
    expect.arrayContaining([
      { x: 1, y: 1 },
      { x: 3, y: 1 },
    ]),
  );
});

test('getSquares for push-straight order, player 1', () => {
  expect(
    getValidSquaresForOrder({
      origin: { x: 2, y: 2 },
      playerID: 0,
      board: {
        x: 4,
        y: 4,
      },
      orderType: 'push-straight',
    }),
  ).toEqual(
    expect.arrayContaining([
      { x: 2, y: 1 },
      { x: 2, y: 3 },
      { x: 1, y: 2 },
      { x: 3, y: 2 },
    ]),
  );

  expect(
    getValidSquaresForOrder({
      origin: { x: 2, y: 2 },
      playerID: 0,
      board: {
        x: 4,
        y: 4,
      },
      orderType: 'push-straight',
    }),
  ).toEqual(
    expect.not.arrayContaining([
      { x: 3, y: 3 },
      { x: 1, y: 1 },
    ]),
  );
});

test('isValidOrder does not mutate the shared order config', () => {
  // isValidOrder used to push onto ORDER_CONFIG's arrays on every call for
  // straight orders, growing them forever (a slow leak on the server, and
  // duplicate squares from getValidSquaresForOrder)
  const squaresArgs = {
    origin: { x: 2, y: 2 },
    playerID: 0,
    board: { x: 4, y: 4 },
  };
  const pushSquares = () =>
    getValidSquaresForOrder({ ...squaresArgs, orderType: 'push-straight' });
  const moveSquares = () =>
    getValidSquaresForOrder({ ...squaresArgs, orderType: 'move-straight' });
  const before = { push: pushSquares(), move: moveSquares() };

  const pushOrder: PushStraightOrder = {
    type: 'push-straight',
    sourcePieceId: 0,
    owner: 0,
    toTarget: { x: 1, y: 0 },
    priority: 2,
  };
  for (let i = 0; i < 100; i++) {
    isValidOrder(0, pushOrder);
    isValidOrder(1, {
      ...pushOrder,
      type: 'move-straight',
      toTarget: { x: 0, y: -1 },
      priority: 1,
    });
  }

  expect(pushSquares()).toEqual(before.push);
  expect(moveSquares()).toEqual(before.move);
  expect(before.push).toHaveLength(4);
});

test('straight orders never target the acting piece own square', () => {
  const origin = { x: 2, y: 2 };
  const board = { x: 4, y: 4 };

  // move straight: only the square ahead (player 1 down the board, player 2 up)
  expect(
    getValidSquaresForOrder({
      origin,
      playerID: 0,
      board,
      orderType: 'move-straight',
    }),
  ).toEqual([{ x: 2, y: 3 }]);
  expect(
    getValidSquaresForOrder({
      origin,
      playerID: 1,
      board,
      orderType: 'move-straight',
    }),
  ).toEqual([{ x: 2, y: 1 }]);

  for (const playerID of [0, 1]) {
    expect(
      getValidSquaresForOrder({
        origin,
        playerID,
        board,
        orderType: 'push-straight',
      }),
    ).not.toContainEqual(origin);
  }
});

describe('isOrderTypeAvailable', () => {
  const queued = [
    { type: 'move-straight' },
    { type: 'place' },
  ] as unknown as Orders;

  test.each([
    ['move-straight', false],
    ['move-diagonal', true],
    ['push-straight', true],
    ['push-diagonal', true],
    // place isn't limited to one per turn
    ['place', true],
  ] as const)('%s available: %s', (type, expected) => {
    expect(isOrderTypeAvailable(type, queued)).toBe(expected);
  });

  test('everything is available with nothing queued', () => {
    expect(isOrderTypeAvailable('move-straight', [])).toBe(true);
  });
});
