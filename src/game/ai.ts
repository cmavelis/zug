/**
 * EXPLORATION: boardgame.io bot support for Zugzwang.
 *
 * Provides the `ai.enumerate` hook that boardgame.io's RandomBot / MCTSBot use
 * to list legal actions. See ai.explore.test.ts for the experiments.
 */
import type { Ctx } from 'boardgame.io';
import type { GameState, GObject } from '@/game/Game';
import type { Order, PlaceOrder } from '@/game/orders';
import { createOrder } from '@/game/orders';
import type { Coordinates } from '@/game/common';
import { addDisplacement, getDisplacement } from '@/game/common';
import {
  type ConfigOrderType,
  canAddPlaceOrder,
  getValidSquaresForOrder,
  isOrderTypeAvailable,
  isValidOrder,
  validateTurnEnd,
} from '@/game/zugzwang/validators';

const PIECE_ORDER_TYPES: Exclude<ConfigOrderType, 'place'>[] = [
  'move-straight',
  'move-diagonal',
  // attack and defend are retired from the game
  'push-straight',
  'push-diagonal',
];

const MOVES_SELF = new Set([
  'move-straight',
  'move-diagonal',
  'push-straight',
  'push-diagonal',
]);

export interface EnumerateOptions {
  /** drop orders that move the acting piece itself off the board */
  pruneSuicide?: boolean;
  /**
   * When asked for a player who has already ended their turn, return actions
   * for the player still planning. Needed for MCTSBot playouts; must be OFF
   * for the Local transport, or the bot will play the human's turn.
   */
  actForOtherPlayer?: boolean;
}

const onBoard = (c: Coordinates, board: Coordinates) =>
  c.x >= 0 && c.y >= 0 && c.x < board.x && c.y < board.y;

/** every legal order for one piece */
export function ordersForPiece(
  G: GameState,
  pieceId: number,
  opts: EnumerateOptions = {},
): Order[] {
  const piece = G.pieces.find((p) => p.id === pieceId);
  if (!piece) return [];
  const result: Order[] = [];
  const seen = new Set<string>();
  for (const type of PIECE_ORDER_TYPES) {
    const squares = getValidSquaresForOrder({
      origin: piece.position,
      playerID: piece.owner,
      board: G.config.board,
      orderType: type,
    });
    for (const square of squares) {
      const toTarget = getDisplacement(piece.position, square);
      const key = `${type}:${toTarget.x},${toTarget.y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const order = createOrder(
        { owner: piece.owner, sourcePieceId: piece.id, toTarget },
        type,
      );
      if (!isValidOrder(piece.owner, order)) continue;
      if (
        opts.pruneSuicide &&
        MOVES_SELF.has(type) &&
        !onBoard(addDisplacement(piece.position, toTarget), G.config.board)
      )
        continue;
      result.push(order);
    }
  }
  return result;
}

/** every legal place order for a player, given orders already queued */
export function placeOrders(G: GameState, owner: 0 | 1): PlaceOrder[] {
  const { board } = G.config;
  const homeRow = owner === 0 ? 0 : board.y - 1;
  const queued = G.orders[owner] || [];
  const takenSquares = new Set(
    queued
      .filter((o) => o.type === 'place')
      .map((o) => `${o.toTarget.x},${o.toTarget.y}`),
  );
  const priorities = G.config.placePriorityAssignment
    ? // canonical: place the remaining pieces in list order
      [remainingToPlace(G, owner)[0]].filter((p) => p !== undefined)
    : [undefined];

  const result: PlaceOrder[] = [];
  for (let x = 0; x < board.x; x++) {
    const target = { x, y: homeRow };
    if (takenSquares.has(`${x},${homeRow}`)) continue;
    if (G.pieces.some((p) => p.position.x === x && p.position.y === homeRow))
      continue;
    for (const priority of priorities) {
      const order = createOrder(
        { owner, sourcePieceId: -1, toTarget: target },
        'place',
      ) as PlaceOrder;
      if (priority !== undefined) order.newPiecePriority = priority;
      if (!canAddPlaceOrder(order, G)) continue;
      result.push(order);
    }
  }
  return result;
}

function remainingToPlace(G: GameState, owner: 0 | 1): number[] {
  const left = [...(G.piecesToPlace?.[owner] || [])];
  for (const o of G.orders[owner] || []) {
    if (o.type !== 'place' || !o.newPiecePriority) continue;
    const i = left.indexOf(o.newPiecePriority);
    if (i >= 0) left.splice(i, 1);
  }
  return left;
}

type BotAction =
  | { move: string; args?: any[] }
  | { payload: { type: string; args: any[]; playerID: string }; type: string };

/**
 * Next actions for one player, in a canonical order: one order for the
 * lowest-id unordered piece, then place orders, then endTurn.
 */
export function enumerateForPlayer(
  G: GameState,
  owner: 0 | 1,
  opts: EnumerateOptions = {},
): { move: string; args?: any[] }[] {
  const queued = G.orders[owner] || [];
  const orderedIds = new Set(queued.map((o) => o.sourcePieceId));
  const nextPiece = G.pieces
    .filter((p) => p.owner === owner && !orderedIds.has(p.id))
    .sort((a, b) => a.id - b.id)[0];

  if (nextPiece) {
    const available = (o: Order) => isOrderTypeAvailable(o.type, queued);
    let options = ordersForPiece(G, nextPiece.id, opts).filter(available);
    // with only some types left, every option may move the piece off the
    // board; a suicidal order still beats an incomplete (unendable) turn
    if (options.length === 0 && opts.pruneSuicide) {
      options = ordersForPiece(G, nextPiece.id, {
        ...opts,
        pruneSuicide: false,
      }).filter(available);
    }
    return options.map((o) => ({ move: 'addOrder', args: [o] }));
  }

  const expected = G.config.expectedNumberOrders?.[owner] ?? 4;
  if (queued.length < expected) {
    const places = placeOrders(G, owner);
    if (places.length > 0) {
      return places.map((o) => ({ move: 'addOrder', args: [o] }));
    }
  }

  if (
    validateTurnEnd(owner, G.orders, G.pieces, G.config.expectedNumberOrders)
      .canEndTurn
  ) {
    return [{ move: 'endTurn' }];
  }
  return [];
}

/**
 * boardgame.io `ai.enumerate`.
 *
 * Simultaneous-turn workaround: MCTSBot's playout always asks for
 * `Object.keys(ctx.activePlayers)[0]` (= '0'), even after player 0 has
 * finished and sits in the 'resolution' stage. In that case we return fully
 * formed actions for whichever player is still planning, so playouts can
 * proceed to turn resolution.
 */
export function makeEnumerate(opts: EnumerateOptions = {}) {
  return (G: GObject, ctx: Ctx, playerID: string): BotAction[] => {
    if (ctx.gameover) return [];
    const active = ctx.activePlayers || {};
    if (active[playerID] === 'planning') {
      return enumerateForPlayer(G, +playerID as 0 | 1, opts);
    }
    if (!opts.actForOtherPlayer) return [];
    const stillPlanning = Object.keys(active).find(
      (id) => active[id] === 'planning',
    );
    if (stillPlanning === undefined) return [];
    return enumerateForPlayer(G, +stillPlanning as 0 | 1, opts).map((a) => ({
      type: 'MAKE_MOVE',
      payload: { type: a.move, args: a.args || [], playerID: stillPlanning },
    }));
  };
}
