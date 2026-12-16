/** move validators for zugzwang game
 */
import type { Piece } from '@/game/pieces';
import type {
  MoveDiagonalOrder,
  MoveStraightOrder,
  Order,
  Orders,
  OrderTypes,
  PlaceOrder,
} from '@/game/orders';
import type { Coordinates } from '@/game/common';
import { addDisplacement } from '@/game/common';
import type { GameState } from '@/game/Game';

export function isDiagonal(vector: Coordinates): boolean {
  const xChangesAllowed = [-1, 1];
  const yChangesAllowed = [-1, 1];

  return (
    xChangesAllowed.includes(vector.x) && yChangesAllowed.includes(vector.y)
  );
}

export function isStraight(vector: Coordinates): boolean {
  if (Math.abs(vector.x) > 0) {
    return vector.y === 0;
  }
  if (Math.abs(vector.y) > 0) {
    return vector.x === 0;
  }
  return false;
}

interface MoveConfig {
  shape: 'straight' | 'diagonal' | 'area';
  xAllowed?: number[];
  yAllowed?: number[]; // remember to invert this for player 2
  absolute?: boolean;
}

export type ConfigOrderType = Exclude<OrderTypes, 'defend'>;

/** each of these order types may be used at most once per player per turn */
export const ONE_PER_TURN_ORDER_TYPES: ReadonlySet<OrderTypes> = new Set([
  'move-straight',
  'move-diagonal',
  'push-straight',
  'push-diagonal',
]);

/** whether `type` can still be ordered, given the player's queued orders */
export function isOrderTypeAvailable(
  type: OrderTypes,
  queuedOrders: Orders = [],
): boolean {
  return (
    !ONE_PER_TURN_ORDER_TYPES.has(type) ||
    !queuedOrders.some((o) => o.type === type)
  );
}

const ORDER_CONFIG: {
  [T in ConfigOrderType]: MoveConfig;
} = {
  attack: {
    shape: 'diagonal',
    xAllowed: [1, -1],
    yAllowed: [1],
  },
  'move-straight': {
    shape: 'straight',
    xAllowed: [0],
    yAllowed: [1],
  },
  'move-diagonal': {
    shape: 'diagonal',
    xAllowed: [1, -1],
    yAllowed: [1],
  },
  'push-straight': {
    shape: 'straight',
    xAllowed: [1, -1],
    yAllowed: [1, -1],
  },
  'push-diagonal': {
    shape: 'diagonal',
    xAllowed: [1, -1],
    yAllowed: [1, -1],
  },
  place: {
    shape: 'area',
    yAllowed: [0],
    absolute: true, // meaning not relative to piece
  },
};

export function isValidOrder(pieceOwner: 0 | 1, order: Order): boolean {
  const config = ORDER_CONFIG[order.type as ConfigOrderType];
  const { shape } = config;
  // copy: the straight branch below appends to these, and must not mutate ORDER_CONFIG
  const xAllowed = config.xAllowed && [...config.xAllowed];
  const yAllowed = config.yAllowed && [...config.yAllowed];

  const yRelative = order.toTarget.y;
  const yChange = pieceOwner === 0 ? yRelative : -yRelative;

  const xChange = order.toTarget.x;

  let angleValid = true;
  if (shape === 'straight') {
    angleValid = isStraight(order.toTarget);
    // could technically be [0,0] with this
    if (xAllowed) xAllowed.push(0);
    if (yAllowed) yAllowed.push(0);
  }
  if (shape === 'diagonal') {
    angleValid = isDiagonal(order.toTarget);
  }
  if (order.type === 'place') {
    return isValidPlaceOrder(order);
  }

  let xValid = true;
  let yValid = true;
  if (xAllowed) {
    xValid = xAllowed.some((i) => i === xChange);
  }
  if (yAllowed) {
    yValid = yAllowed.some((i) => i === yChange);
  }

  return xValid && yValid && angleValid;
}

export function isValidMoveDiagonal(
  piece: Piece,
  move: MoveDiagonalOrder,
): boolean {
  return isDiagonal(move.toTarget);
}

export function isValidMoveStraight(
  piece: Piece,
  move: MoveStraightOrder,
): boolean {
  // assume moves can only go one direction
  const yChangeAllowed = piece.owner === 0 ? 1 : -1;
  const xChangeAllowed = 0;

  const yChange = move.toTarget.y;
  const xChange = move.toTarget.x;

  return yChange === yChangeAllowed && xChange === xChangeAllowed;
}

export function isValidPlaceOrder(order: PlaceOrder): boolean {
  const yChangeAllowed = order.owner === 0 ? 0 : 3; // place is relative to 0, 0
  const yChange = order.toTarget.y;
  return yChange === yChangeAllowed;
}

export function canAddPlaceOrder(order: PlaceOrder, G: GameState): boolean {
  if (!isValidPlaceOrder(order)) {
    return false;
  }
  if (G.config.placePriorityAssignment) {
    if (!order.newPiecePriority) {
      return false;
    }
    const { owner } = order;
    const { piecesToPlace } = G;
    if (!piecesToPlace || !piecesToPlace[owner] || !piecesToPlace[owner].length)
      return false;

    const piecesAlreadyBeingPlaced = G.orders[owner]
      .filter((order): order is PlaceOrder => order.type === 'place')
      .map((order) => order.newPiecePriority);
    const piecesLeftToPlace: number[] = [];
    piecesToPlace[owner].forEach((p) => {
      if (piecesAlreadyBeingPlaced.includes(p)) {
        const toRemove = piecesAlreadyBeingPlaced.findIndex((i) => i === p);
        piecesAlreadyBeingPlaced.splice(toRemove, 1);
      } else {
        piecesLeftToPlace.push(p);
      }
    });

    return piecesLeftToPlace.includes(order.newPiecePriority);
  } else {
    return true;
  }
}

// TODO does the origin solve the need for other order info?
export function getValidSquaresForOrder({
  origin = { x: 0, y: 0 },
  playerID,
  board,
  orderType,
}: {
  origin?: Coordinates;
  playerID: number;
  board: Coordinates;
  orderType: ConfigOrderType;
}) {
  // TODO:  make vectors, invert, translate

  const config = ORDER_CONFIG[orderType];
  const rawVectors: Coordinates[] = [];
  if (config.shape === 'straight') {
    config.xAllowed?.forEach((x) => rawVectors.push({ x, y: 0 }));
    config.yAllowed?.forEach((y) =>
      // invert as we create
      rawVectors.push({ x: 0, y: playerID === 0 ? y : -y }),
    );

    // a 0 in xAllowed/yAllowed (e.g. move-straight's xAllowed: [0]) yields a
    // zero vector, which would target the acting piece's own square
    const translatedVectors = rawVectors
      .filter((vector) => vector.x !== 0 || vector.y !== 0)
      .map((vector) => addDisplacement(vector, origin));

    return translatedVectors;
  }

  // get valid X
  const xArray =
    config.xAllowed?.map((x) => x + origin.x) ||
    Array.from({ length: board.x }, (v, i) => i);

  // get valid Y
  let yAllowed = config.yAllowed?.map((y) => origin.y + y);
  // invert y for player 2
  if (playerID === 1 && config.yAllowed) {
    if (config.absolute) {
      yAllowed = config.yAllowed.map((y) => board.y - 1 - y);
    } else {
      yAllowed = config.yAllowed.map((y) => origin.y - y);
    }
  }

  const yArray = yAllowed || Array.from({ length: board.y }, (v, i) => i);

  const allCoords: Coordinates[] = xArray.flatMap((xVal) => {
    return yArray.map((yVal) => {
      return { x: xVal, y: yVal };
    });
  });
  return allCoords;
}

export interface TurnValidationResult {
  canEndTurn: boolean;
  errorMessage?: string;
}

export function validateTurnEnd(
  playerID: number,
  orders: { [playerID: number]: Orders },
  pieces: Piece[],
  expectedTotalOrders: { [i: number]: number } = { 0: 4, 1: 4 },
): TurnValidationResult {
  const playerOrders = orders[playerID] || [];

  // Get the number of pieces the player currently has on the board
  const currentPieces = pieces.filter((p) => p.owner === playerID).length;

  // Calculate how many move/push orders the player has
  const moveOrders = playerOrders.filter((o) => o.type !== 'place').length;

  // Check if they have the right number of total orders
  if (playerOrders.length < expectedTotalOrders[playerID]) {
    return {
      canEndTurn: false,
    };
  }

  // Check if move orders don't exceed current pieces
  if (moveOrders > currentPieces) {
    return {
      canEndTurn: false,
    };
  }

  // Check if all existing pieces have orders (if they have pieces)
  if (currentPieces > 0) {
    const orderedPieceIds = new Set(
      playerOrders
        .filter((o) => o.type !== 'place')
        .map((o) => o.sourcePieceId),
    );
    const piecesWithoutOrders = pieces
      .filter((p) => p.owner === playerID)
      .filter((p) => !orderedPieceIds.has(p.id));

    if (piecesWithoutOrders.length > 0) {
      return {
        canEndTurn: false,
        errorMessage: `Pieces ${piecesWithoutOrders
          .map((p) => p.id)
          .join(', ')} don't have actions`,
      };
    }
  }

  return {
    canEndTurn: true,
  };
}
