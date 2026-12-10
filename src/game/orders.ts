import { cloneDeep, countBy, forOwn, isEqual, remove, zip } from 'lodash';
import {
  type Coordinates,
  getDisplacement,
  isOrthogonal,
  sumToUnitVector,
} from '@/game/common';
import {
  addDisplacement,
  arrayToCoordinates,
  coordinatesToArray,
  getPiece,
  reportError,
} from '@/game/common';
import type {
  GameEvent,
  GameState,
  GameStateHistory,
  GObject,
} from '@/game/Game';
import {
  isValidMoveDiagonal,
  isValidMoveStraight,
  isValidOrder,
} from '@/game/zugzwang/validators';
import { logProxy } from '@/utils';
import type { Piece, PieceToCreate } from '@/game/pieces';
import { createPiece, generatePiecePriority, getPieces } from '@/game/pieces';
import {
  MOVES_CAN_PUSH,
  type PushRestrictionsConfig,
} from '@/game/zugzwang/config';

// orders are stored with displacement from piece to target
export interface OrderBase {
  sourcePieceId: number;
  toTarget: Coordinates;
  owner: 0 | 1;
  priority: number;
}

export const ORDER_ENUM: { [key: string]: OrderTypes } = {
  moveStraight: 'move-straight',
  pushStraight: 'push-straight',
  moveDiagonal: 'move-diagonal',
  pushDiagonal: 'push-diagonal',
};

export const ORDER_PRIORITIES = {
  // defend: 1,
  'move-straight': 1,
  'push-straight': 2,
  attack: 3,
  'move-diagonal': 3,
  'push-diagonal': 4,
  place: 5,
};

export type OrderTypes = keyof typeof ORDER_PRIORITIES;

export interface MoveStraightOrder extends OrderBase {
  type: 'move-straight';
}

export interface MoveDiagonalOrder extends OrderBase {
  type: 'move-diagonal';
}

export interface PushStraightOrder extends OrderBase {
  type: 'push-straight';
}

export interface PushDiagonalOrder extends OrderBase {
  type: 'push-diagonal';
}

export interface AttackOrder extends OrderBase {
  type: 'attack';
}

export interface PlaceOrder extends OrderBase {
  type: 'place';
  newPiecePriority?: number;
}

type MoveOrder = MoveStraightOrder | MoveDiagonalOrder;

export type Order =
  | MoveOrder
  | AttackOrder
  | PushDiagonalOrder
  | PushStraightOrder
  | PlaceOrder;

export type Orders = Order[];

interface Move {
  id: number;
  newPosition: Coordinates;
}

/**
 * If `move` targets a square that an already-queued move is moving a piece into,
 * returns a move that pushes that piece one step further in the same direction.
 */
function recalculatePush(
  G: GameStateHistory,
  move: Move | undefined,
  queuedMoves: Move[],
): Move | undefined {
  if (!move) return undefined;
  const piece = getPiece(G, move.id);
  const intersectingMove = queuedMoves.find((queued) =>
    isEqual(queued.newPosition, move.newPosition),
  );
  if (!piece || !intersectingMove) return undefined;

  const vector = getDisplacement(piece.position, move.newPosition);
  return {
    id: intersectingMove.id,
    newPosition: addDisplacement(intersectingMove.newPosition, vector),
  };
}

function removePieces(G: GameState, pieceIDs: (number | undefined)[]) {
  const { cells, pieces } = G;

  pieceIDs.forEach((id) => {
    if (id === undefined) return;
    console.log('deleting piece with id:', id);
    // empty the cells
    cells[cells.findIndex((c) => c === id)] = null;
    // remove pieces
    remove(pieces, (p) => p.id === id);
  });
}

function movePieces(G: GameState, moveArray: Move[]) {
  const { cells, pieces } = G;

  moveArray.forEach((move) => {
    console.log('moving piece:', move.id);

    const movedPiece = pieces.find((p) => p.id === move.id);
    if (!movedPiece) return;

    console.log('moving to', move.newPosition);
    const newPosition = coordinatesToArray(move.newPosition, G.config.board);
    movedPiece.position = move.newPosition;
    const oldPosition = cells.findIndex((i) => i === move.id);
    cells[oldPosition] = null;
    cells[newPosition] = move.id;
  });
}

export function orderResolver({ G }: { G: GObject }) {
  const { cells, orders, pieces, score } = G;

  // TODO: validate # of orders. see https://discord.com/channels/1123769624719265922/1123769625168072714/1379887672029483211
  let turnHistory: GameStateHistory[] = [];
  let orderPairs: (Order | null)[][];
  // the orders resolving in the current step (resolve simultaneously)
  let ordersInStep: (Order | null)[] = [];

  // add history step with all orders
  turnHistory.push(
    cloneDeep({
      cells,
      orders,
      pieces,
      score,
    }),
  );

  // "piece" variant sorts orders by piece ID instead of as submitted
  if (G.config.priority === 'piece') {
    orderPairs = arrangeOrderPairs(G, orders[0], orders[1]);
  } else {
    // @ts-expect-error order potentially undefined
    orderPairs = zip(orders[0], orders[1]);
  }

  const numberOrders = orderPairs.length;
  for (let i = 0; i < numberOrders; i++) {
    const ordersToResolve = orderPairs[i];
    ordersInStep = ordersToResolve;

    // for history
    const ordersUsed = {
      0: ordersToResolve[0] ? [ordersToResolve[0]] : [],
      1: ordersToResolve[1] ? [ordersToResolve[1]] : [],
    };
    if (ordersToResolve[0] || ordersToResolve[1]) {
      // copy game state for player review
      turnHistory.push(
        cloneDeep({
          cells,
          orders: ordersUsed,
          pieces,
          score,
        }),
      );
    }

    // sort for sequential moves
    ordersToResolve.sort((a, b) => {
      if (!a || !b) return 0;
      return a.priority - b.priority;
    });
    console.log('resolving orders:');
    logProxy(ordersToResolve);

    // concurrent move resolution
    if (
      ordersToResolve[0] &&
      ordersToResolve[1] &&
      ordersToResolve[0].priority === ordersToResolve[1].priority
    ) {
      const pieceIDsToRemove: (number | undefined)[] = [];
      switch (ordersToResolve[0].type) {
        case 'attack':
          pieceIDsToRemove.push(applyAttack(ordersToResolve[0]));
          pieceIDsToRemove.push(applyAttack(ordersToResolve[1]));
          break;
        case 'move-straight':
        case 'move-diagonal': {
          // @ts-ignore -- Haven't explicitly checked the type of [1], but order priorities are unique
          if (didMovesCancel(ordersToResolve[0], ordersToResolve[1])) {
            break;
          }
          const moveArray = [];
          moveArray.push(...applyMove(ordersToResolve[0]));
          // @ts-ignore -- Haven't explicitly checked the type of [1], but order priorities are unique
          moveArray.push(...applyMove(ordersToResolve[1]));
          movePieces(G, moveArray);
          break;
        }
        case 'push-diagonal':
        case 'push-straight': {
          const targetCheck = didMovesCancel(
            // @ts-ignore -- Haven't explicitly checked the type of [1], but order priorities are unique
            ordersToResolve[0],
            ordersToResolve[1],
          );
          if (targetCheck && targetCheck.targetEachOther) {
            break;
          }
          // pushArray: moves that should be applied to each piece pushed
          const pushArrayOne = applyPush(ordersToResolve[0]);
          // @ts-ignore -- Haven't explicitly checked the type of [1], but order priorities are unique
          const pushArrayTwo = applyPush(ordersToResolve[1]);
          /**
           * *** filtering push arrays
           * situation 1:
           * - slide past
           * - - if `id` has already been moved => skip rest of array
           * situation 2:
           * - target same square
           * - - if same space targeted at same time, cancel moves (for now, maybe add vectors in future)
           */

          const movesToApply: Move[] = [];
          let applyMovesOne = true;
          let applyMovesTwo = true;

          // pairwise intent resolution
          let i = 0;
          while (i >= 0) {
            const moveOne: Move | undefined = pushArrayOne[i];
            const moveTwo: Move | undefined = pushArrayTwo[i];

            // both chains reach the same piece at the same time
            // => combine directions on that piece
            if (moveOne && moveTwo && moveOne.id === moveTwo.id) {
              const order1 = ordersToResolve[0];
              const order2 = ordersToResolve[1] as
                | PushStraightOrder
                | PushDiagonalOrder;

              // tied pushes of the same type into the same square are either
              // opposed (cancel) or orthogonal (combine)
              const sharedTarget = getPiece(G, moveOne.id);
              if (
                !sharedTarget ||
                !isOrthogonal(order1.toTarget, order2.toTarget)
              ) {
                movesToApply.length = 0;
                break;
              }

              const normalizedVectorSum = sumToUnitVector(
                order1.toTarget,
                order2.toTarget,
              );
              // the combined push starts a fresh chain from the shared target;
              // the pieces behind it were blocked, so their moves are dropped
              movesToApply.length = 0;
              movesToApply.push(
                ...getPushes(sharedTarget, normalizedVectorSum),
              );
              break;
            }

            // chains collide => both are blocked from the front, so every
            // move queued for them so far is dropped (movesToApply.length = 0)

            // target same spot => cancel all pushes
            if (
              moveOne &&
              moveTwo &&
              isEqual(moveOne.newPosition, moveTwo.newPosition)
            ) {
              // if that spot is occupied, both chains push its piece next:
              // these colliding pieces stay put, and the shared piece gets the
              // combined push on the next pass
              const nextOne = pushArrayOne[i + 1];
              const nextTwo = pushArrayTwo[i + 1];
              if (nextOne && nextTwo && nextOne.id === nextTwo.id) {
                i++;
                continue;
              }
              movesToApply.length = 0;
              break;
            }

            // if pieces targeting each other's spots => cancel all pushes
            if (moveOne && moveTwo) {
              const pieceOne = getPiece(G, moveOne.id);
              const pieceTwo = getPiece(G, moveTwo.id);
              if (
                pieceOne &&
                pieceTwo &&
                isEqual(moveOne.newPosition, pieceTwo.position) &&
                isEqual(pieceOne.position, moveTwo.newPosition)
              ) {
                movesToApply.length = 0;
                break;
              }
            }

            // exit loop if nothing left
            if (!moveOne && !moveTwo) {
              break;
            }

            // if id has already been moved, prevent rest of chain
            if (movesToApply.some((move) => move.id === moveOne?.id)) {
              applyMovesOne = false;
            }
            if (movesToApply.some((move) => move.id === moveTwo?.id)) {
              applyMovesTwo = false;
            }

            // if new position is occupied as a result of previous push, recalculate push chain
            // both are computed before either is queued so neither player's push sees the other's
            // skipped for a chain that has already been stopped, so its dropped moves can't bump pieces
            const recalculatedPushOne = recalculatePush(
              G,
              applyMovesOne ? moveOne : undefined,
              movesToApply,
            );
            const recalculatedPushTwo = recalculatePush(
              G,
              applyMovesTwo ? moveTwo : undefined,
              movesToApply,
            );
            if (recalculatedPushOne) movesToApply.push(recalculatedPushOne);
            if (recalculatedPushTwo) movesToApply.push(recalculatedPushTwo);

            // queue up moves
            if (moveOne && applyMovesOne) movesToApply.push(moveOne);
            if (moveTwo && applyMovesTwo) movesToApply.push(moveTwo);

            i++;
          }

          console.log('applying moves:');
          logProxy(movesToApply);
          movePieces(G, movesToApply);
          break;
        }
        case 'place':
          applyPlace(ordersToResolve[0]);
          // @ts-ignore -- Haven't explicitly checked the type of [1], but order priorities are unique
          applyPlace(ordersToResolve[1]);
      }
      if (G.config.outOfBounds === 'immediate' || !G.config.outOfBounds) {
        pieceIDsToRemove.push(...findOutOfBoundsPieces(G));
      }
      pieceIDsToRemove.push(...findOverlappingPieces(G));
      if (pieceIDsToRemove.length > 0) {
        const eventsToAdd: GameEvent[] = pieceIDsToRemove.flatMap((id) =>
          typeof id === 'number'
            ? {
                type: 'destroy',
                sourcePieceId: id,
              }
            : [],
        );
        turnHistory = addEventsToHistory(G, turnHistory, eventsToAdd);
      }
      removePieces(G, pieceIDsToRemove);
    } else {
      // sequential move resolution, already sorted by priority
      ordersToResolve.forEach((order) => {
        // allows for < 4 orders per person without error
        if (!order) return;
        const pieceIDsToRemove: (number | undefined)[] = [];
        switch (order.type) {
          case 'attack':
            pieceIDsToRemove.push(applyAttack(order));
            break;
          case 'move-straight':
          case 'move-diagonal':
            movePieces(G, applyMove(order));
            break;
          case 'push-straight':
          case 'push-diagonal':
            movePieces(G, applyPush(order));
            break;
          case 'place':
            applyPlace(order);
        }
        if (G.config.outOfBounds === 'immediate') {
          pieceIDsToRemove.push(...findOutOfBoundsPieces(G));
        }
        pieceIDsToRemove.push(...findOverlappingPieces(G));
        if (pieceIDsToRemove.length > 0) {
          const eventsToAdd: GameEvent[] = pieceIDsToRemove.flatMap((id) =>
            typeof id === 'number'
              ? {
                  type: 'destroy',
                  sourcePieceId: id,
                }
              : [],
          );
          turnHistory = addEventsToHistory(G, turnHistory, eventsToAdd);
        }
        removePieces(G, pieceIDsToRemove);
      });
    }
    // -- CLEANUP --
    // truncate cells array if it got weird from pieces being pushed off
    const cellsArraySize = G.config.board.x * G.config.board.y;
    if (G.cells.length > cellsArraySize) {
      G.cells.length = cellsArraySize;
    }
  }

  // check if a piece will move out of a specific position with equal priority
  function willPieceMoveOutOfPosition(
    pieceId: number,
    currentOrder: MoveDiagonalOrder,
  ): boolean {
    const targetPiece = pieces.find((p) => p.id === pieceId);
    if (!targetPiece) {
      return false;
    }
    const { priority } = currentOrder;

    // get priority-tied diagonal move for target piece. Only orders in the
    // current step count: a move in a later step hasn't vacated the square yet
    const pieceDiagonalMoveOrder = ordersInStep.find(
      (o): o is Order =>
        !!o &&
        o.sourcePieceId === pieceId &&
        o.type === 'move-diagonal' &&
        o.priority == priority,
    );

    if (!pieceDiagonalMoveOrder) {
      return false;
    }

    // if there's something there, move is blocked
    const moveTarget = addDisplacement(
      targetPiece.position,
      pieceDiagonalMoveOrder.toTarget,
    );
    const blockingPiece = pieces.find((p) => isEqual(p.position, moveTarget));

    return !blockingPiece;
  }

  // return array of "pushes" to be applied
  function applyMove(order: MoveStraightOrder | MoveDiagonalOrder): Move[] {
    const movedPiece = pieces.find((p) => p.id === order.sourcePieceId);
    // piece might be removed prior to action
    if (!movedPiece) {
      console.log('piece ', order.sourcePieceId, ' no longer exists');
      return [];
    }

    // validate
    if (
      order.type === 'move-straight' &&
      !isValidMoveStraight(movedPiece, order)
    ) {
      console.log(JSON.parse(JSON.stringify(order)));
      reportError('Invalid action received');
    }
    if (
      order.type === 'move-diagonal' &&
      !isValidMoveDiagonal(movedPiece, order)
    ) {
      console.log(JSON.parse(JSON.stringify(order)));
      reportError('Invalid action received');
    }

    // apply effects
    if (MOVES_CAN_PUSH) {
      const pushesArray = getPushes(movedPiece, order.toTarget);
      console.log('pushesArray', pushesArray);

      // do another check?
      return pushesArray;
    } else {
      const newPosition = addDisplacement(movedPiece.position, order.toTarget);
      const maybePiece = pieces.find((p) => isEqual(p.position, newPosition));
      if (maybePiece) {
        // For diagonal moves, check if the blocking piece will move out of this specific position
        if (
          order.type === 'move-diagonal' &&
          willPieceMoveOutOfPosition(maybePiece.id, order)
        ) {
          return [{ id: movedPiece.id, newPosition }];
        }
        return [];
      }
      return [{ id: movedPiece.id, newPosition }];
    }
  }

  // return array of "pushes" to be applied
  function applyPush(order: PushStraightOrder | PushDiagonalOrder): Move[] {
    const pushingPiece = pieces.find((p) => p.id === order.sourcePieceId);
    // piece might be removed prior to action
    if (!pushingPiece) {
      console.log('piece ', order.sourcePieceId, ' no longer exists');
      return [];
    }
    // check restriction rules
    if (G.config.piecePushRestrictions) {
      const newPosition = addDisplacement(
        pushingPiece.position,
        order.toTarget,
      );
      const targetPiece = pieces.find((p) => isEqual(p.position, newPosition));
      if (!targetPiece) {
        return [];
      }

      if (
        !canPushWithConfig(
          G.config.piecePushRestrictions,
          pushingPiece,
          targetPiece,
        )
      ) {
        return [];
      }
    }

    // apply effects
    const pushesArray = getPushes(pushingPiece, order.toTarget);
    pushesArray.shift();
    console.log('pushesArray', pushesArray);

    // do another check?
    return pushesArray;
  }

  // returns attacked piece ID
  function applyAttack(order: Order) {
    // filter for order type
    if (order.type === 'attack') {
      const actingPiece = pieces.find((p) => p.id === order.sourcePieceId);
      if (!actingPiece) {
        console.log('piece ', order.sourcePieceId, ' no longer exists');
        return;
      }

      if (!(actingPiece && isValidOrder(actingPiece.owner, order))) {
        console.log(order && JSON.parse(JSON.stringify(order)));
        console.log(actingPiece && JSON.parse(JSON.stringify(actingPiece)));
        reportError('Invalid action received');
      }

      const targetSquare = addDisplacement(
        actingPiece.position,
        order.toTarget,
      );
      const targetPiece = pieces.find((p) => isEqual(p.position, targetSquare));

      if (actingPiece && targetPiece && !targetPiece.isDefending) {
        return targetPiece.id;
      }
    }
  }

  function applyPlace(order: PlaceOrder) {
    const pieceToCreate: PieceToCreate = {
      owner: order.owner,
      position: order.toTarget,
    };
    if (order.newPiecePriority) pieceToCreate.priority = order.newPiecePriority;
    createPiece({
      G,
      pieceToCreate,
    });
  }

  function getPushes(pushingPiece: Piece, vector: Coordinates) {
    const pushesArray: Move[] = [];
    const checkPush = (
      currentArray: Move[] = [],
      pushingPiece: Piece,
      vector: Coordinates,
    ) => {
      const newPosition = addDisplacement(pushingPiece.position, vector);
      currentArray.push({ id: pushingPiece.id, newPosition });
      const maybePiece = pieces.find((p) => isEqual(p.position, newPosition));

      if (maybePiece) {
        checkPush(currentArray, maybePiece, vector);
      } else {
        pushesArray.push(...currentArray);
      }
    };
    checkPush([], pushingPiece, vector);

    // do another check?
    return pushesArray;
  }

  function didMovesCancel(order1: MoveOrder, order2: MoveOrder) {
    const movedPiece1 = pieces.find((p) => p.id === order1.sourcePieceId);
    if (!movedPiece1) {
      return false;
    }
    const movedPiece2 = pieces.find((p) => p.id === order2.sourcePieceId);
    if (!movedPiece2) {
      return false;
    }

    const target1 = addDisplacement(movedPiece1.position, order1.toTarget);
    const target2 = addDisplacement(movedPiece2.position, order2.toTarget);

    const targetEachOther =
      isEqual(target1, movedPiece2.position) &&
      isEqual(target2, movedPiece1.position);
    // TODO: remove this condition from tied pushes
    const targetSameSquare = isEqual(target1, target2);

    // noinspection RedundantIfStatementJS
    if (targetEachOther || targetSameSquare) {
      return {
        targetEachOther,
        targetSameSquare,
      };
    }
    return false;
  }

  // clear orders out for next turn
  orders[0] = [];
  orders[1] = [];

  // ----------------- END OF TURN -------------------------
  // set all pieces to 'not defending'
  pieces
    .filter((p) => p.isDefending)
    .forEach((p) => {
      p.isDefending = false;
    });

  // remove OB pieces
  const outOfBoundsPieces = [];
  if (G.config.outOfBounds === 'turnEnd') {
    outOfBoundsPieces.push(...findOutOfBoundsPieces(G));
  }
  if (outOfBoundsPieces.length > 0) {
    turnHistory = addEventsToHistory(
      G,
      turnHistory,
      outOfBoundsPieces.map((id) => ({
        type: 'destroy',
        sourcePieceId: id,
      })),
    );
    removePieces(G, outOfBoundsPieces);
  }

  // score & remove pieces in the goal
  const toRemove: number[] = [];
  pieces.forEach((p) => {
    if (p.owner === 0 && p.position.y === 3) {
      toRemove.push(p.id);
      G.score[0] += 1;
    } else if (p.owner === 1 && p.position.y === 0) {
      toRemove.push(p.id);
      G.score[1] += 1;
    }
  });

  if (toRemove.length > 0) {
    // add score events to history
    turnHistory = addEventsToHistory(
      G,
      turnHistory,
      toRemove.map((id) => ({
        type: 'score',
        sourcePieceId: id,
      })),
    );
    removePieces(G, toRemove);
  }

  // add turn end state to history
  turnHistory.push(
    cloneDeep({
      cells,
      orders: [],
      pieces,
      score,
    }),
  );
  G.history.push(turnHistory);

  // assigned priority placement
  if (G.config.placePriorityAssignment) {
    G.piecesToPlace = {};
    for (const p of [0, 1]) {
      const numberCurrentPieces = getPieces({
        G,
        playerID: p as 0 | 1,
      }).length;
      // assume this property is optional to keep old games playable (2026-06-22)
      const maxPiecesPerPlayer = G.config.expectedNumberPieces
        ? G.config.expectedNumberPieces[p]
        : 4;
      G.piecesToPlace[p] = Array(maxPiecesPerPlayer - numberCurrentPieces)
        .fill(1)
        .reduce((accumulator: number[]) => {
          const nextPriority = generatePiecePriority({
            G,
            pieceToCreate: { owner: p as 0 | 1 },
            excludePriorities: accumulator,
          });
          return accumulator.concat([nextPriority]);
        }, []);
      console.log(
        `Player ${p}, placing the following pieces: ${G.piecesToPlace[p]}`,
      );
    }
  }

  return G;
}

export function createOrder(
  order: Omit<OrderBase, 'priority'>,
  type: OrderTypes,
): Order {
  return {
    ...order,
    type,
    priority: ORDER_PRIORITIES[type],
  };
}

function findOutOfBoundsPieces(G: GameState): number[] {
  const pieceIDs: number[] = [];

  // pieces off the board
  G.pieces.forEach((p) => {
    if (!isPositionOnBoard(G, p.position)) {
      pieceIDs.push(p.id);
      console.log(p.id, 'is not on board');
    }
  });

  return pieceIDs;
}

// get ids for pieces that need to be removed
function findOverlappingPieces(G: GameState): number[] {
  const pieceIDs: number[] = [];

  // overlapping pieces -- should I not allow this to happen in the first place?
  const overlapPositions = countBy(G.pieces, (p) =>
    coordinatesToArray(p.position, G.config.board),
  );
  forOwn(overlapPositions, (v, k) => {
    // if 2 pieces found at position
    if (v > 1) {
      // key is the position as an array index, so convert to coord
      const overlapCoordinate = arrayToCoordinates(Number(k), G.config.board);
      const filterPieces = G.pieces.filter((p) => {
        if (isEqual(p.position, overlapCoordinate)) {
          console.log('overlap:', overlapCoordinate);
          logProxy(p);
          return true;
        }
      });
      filterPieces.forEach((p) => {
        pieceIDs.push(p.id);
        console.log(p.id, 'overlaps another piece');
      });
    }
  });

  return pieceIDs;
}

// assumes rectangular board
function isPositionOnBoard(G: GameState, position: Coordinates): boolean {
  if (position.x < 0 || position.x >= G.config.board.x) {
    return false;
  }
  return !(position.y < 0 || position.y >= G.config.board.y);
}

export function createOrderArrayCompareFn(
  G: GameState,
): (orderA: Order | null, orderB: Order | null) => number {
  return (orderA, orderB) => {
    if (orderA === null || orderB === null) {
      return 0;
    }
    const pieceA = getPiece(G, orderA.sourcePieceId);
    const pieceB = getPiece(G, orderB.sourcePieceId);

    let priorityPieceA;
    let priorityPieceB;

    // 'place' action has no piece associated
    if (!pieceA) {
      if ('newPiecePriority' in orderA && orderA.newPiecePriority) {
        priorityPieceA = orderA.newPiecePriority;
      } else {
        return 1;
      }
    } else {
      priorityPieceA = pieceA.priority;
    }
    if (!pieceB) {
      if ('newPiecePriority' in orderB && orderB.newPiecePriority) {
        priorityPieceB = orderB.newPiecePriority;
      } else {
        return -1;
      }
    } else {
      priorityPieceB = pieceB.priority;
    }

    // compare piece priorities
    if (priorityPieceA < priorityPieceB) {
      return -1;
    }
    if (priorityPieceA > priorityPieceB) {
      return 1;
    }

    // if equal, then compare:
    if (orderA.priority < orderB.priority) {
      return -1;
    }
    if (orderA.priority > orderB.priority) {
      return 1;
    }

    return 0;
  };
}

type OrderArray = (Order | null)[];
type OrderPairArray = OrderArray[];

export function arrangeOrderPairs(
  G: GameState,
  orderArray0: OrderArray,
  orderArray1: OrderArray,
): OrderPairArray {
  // first, sort the arrays by priority for easy iteration
  const orderArray0Sorted = orderArray0
    .slice()
    .sort(createOrderArrayCompareFn(G));
  const orderArray1Sorted = orderArray1
    .slice()
    .sort(createOrderArrayCompareFn(G));

  const orderPairs: OrderPairArray = [];

  let iterating = true;
  let array0index = 0;
  let array1index = 0;

  // pair up exact priority matches for resolver to run through
  while (iterating) {
    const order0 = orderArray0Sorted[array0index];
    let piece0;
    // priority comparison is piece priority, or newPiecePriority in the case of place actions
    let priority0 = 99;
    let priority1 = 99;

    if (order0) {
      piece0 = getPiece(G, order0.sourcePieceId);
      if ('newPiecePriority' in order0 && order0.newPiecePriority) {
        priority0 = order0.newPiecePriority;
      }
    }
    if (piece0 && piece0.priority > 0) {
      priority0 = piece0.priority;
    }

    const order1 = orderArray1Sorted[array1index];
    let piece1;
    if (order1) {
      piece1 = getPiece(G, order1.sourcePieceId);
      if ('newPiecePriority' in order1 && order1.newPiecePriority) {
        priority1 = order1.newPiecePriority;
      }
    }
    if (piece1 && piece1.priority > 0) {
      priority1 = piece1.priority;
    }

    let addOrder0 = false;
    let addOrder1 = false;
    const nextPair: OrderArray = [null, null];

    // if no order for one list, can skip piece comparison
    if (!(order0 && order1)) {
      addOrder0 = !!order0;
      addOrder1 = !!order1;
    } else if (priority0 !== priority1) {
      // pieces, unequal priority
      if (priority0 < priority1) {
        addOrder0 = true;
      } else if (priority0 > priority1) {
        addOrder1 = true;
      }
    } else {
      // piece priority tied, or place action taken; compare order intrinsic priority
      if (order0.priority < order1.priority) {
        addOrder0 = true;
      } else if (order0.priority > order1.priority) {
        addOrder1 = true;
      } else if (order0.priority === order1.priority) {
        addOrder0 = true;
        addOrder1 = true;
      }
    }

    if (addOrder0) {
      nextPair[0] = order0;
      array0index++;
    }
    if (addOrder1) {
      nextPair[1] = order1;
      array1index++;
    }
    if (!(addOrder0 || addOrder1)) {
      iterating = false;
    } else {
      orderPairs.push(nextPair);
    }
  }

  return orderPairs;
}

const addEventsToHistory = (
  G: GameState,
  historyArray: GameStateHistory[],
  events: GameEvent[],
) => {
  if (events.length === 0) {
    console.error('Events array length 0');
    console.trace();
    return historyArray;
  }
  const newHistoryArray = historyArray.slice();
  newHistoryArray.push(
    cloneDeep({
      cells: G.cells,
      orders: [] as Orders[],
      pieces: G.pieces,
      score: G.score,
      events,
    }),
  );
  return newHistoryArray;
};

export const canPushWithConfig = (
  pushConfig: PushRestrictionsConfig,
  pushingPiece: Piece,
  targetPiece: Piece,
) => {
  const { multiply, add } = pushConfig;
  const adjustedPriority = pushingPiece.priority * (multiply || 1) + (add || 0);
  return adjustedPriority >= targetPiece.priority;
};
