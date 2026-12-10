import type { GameState, GameStateHistory } from '@/game/Game';
import type { Orders } from '@/game/orders';
import { isNumber } from 'lodash';

export interface Coordinates {
  x: number;
  y: number;
}

// assumes everything starts at 0
export const coordinatesToArray = (
  coordinates: Coordinates,
  shape: Coordinates,
) => {
  // off board -
  if (coordinates.y < 0 || coordinates.x < 0) {
    return -999;
  }
  // off board +
  if (coordinates.y >= shape.y || coordinates.x >= shape.x) {
    return 999;
  }
  return shape.x * coordinates.y + coordinates.x;
};

// assumes everything starts at 0
export const arrayToCoordinates = (arrayIndex: number, shape: Coordinates) => {
  const remainderX = arrayIndex % shape.x;
  const y = (arrayIndex - remainderX) / shape.x;

  return { x: remainderX, y };
};

export const getDisplacement = (start: Coordinates, end: Coordinates) => {
  return { x: end.x - start.x, y: end.y - start.y };
};

export const addDisplacement = (
  start: Coordinates,
  displacement: Coordinates,
) => {
  return { x: start.x + displacement.x, y: start.y + displacement.y };
};

export const sumToUnitVector = (vector1: Coordinates, vector2: Coordinates) => {
  const summed = addDisplacement(vector1, vector2);
  return {
    x: Math.sign(summed.x),
    y: Math.sign(summed.y),
  };
};

export const isOppositeVector = (
  vector1: Coordinates,
  vector2: Coordinates,
) => {
  return vector1.x === -vector2.x && vector1.y === -vector2.y;
};

export const isOrthogonal = (vector1: Coordinates, vector2: Coordinates) => {
  const dotProduct = vector1.x * vector2.x + vector1.y * vector2.y;
  return Math.abs(dotProduct) < 1e-10;
};

export const doesIndexMatchCoordinate = ({
  index,
  board,
  x,
  y,
}: {
  index: number;
  board: Coordinates;
  x?: number;
  y?: number;
}) => {
  const coordinates = arrayToCoordinates(index, board);
  let matchX = true;
  let matchY = true;
  if (isNumber(x)) {
    matchX = coordinates.x === x;
  }
  if (isNumber(y)) {
    matchY = coordinates.y === y;
  }
  return matchX && matchY;
};

export function reportError(e: string) {
  console.error(e);
}

export const getPiece = (G: GameStateHistory, id: number) => {
  return G.pieces.find((p) => p.id === id);
};

export const stripSecrets = (
  G: GameState,
  playerID: string | null,
): GameState => {
  // TODO: re-implement spectators seeing pending orders here
  // spectator ID is null
  const orders: { [key: number]: Orders } = {};
  if (playerID === null) {
    return { ...G, orders };
  }
  const playerNumber = Number(playerID);
  if ([0, 1].includes(playerNumber)) {
    orders[playerNumber] = G.orders[playerNumber];
  }
  return { ...G, orders };
};

export const randomFromArray = <T>(choiceArray: Array<T>): T => {
  const randomIndex = Math.floor(Math.random() * choiceArray.length);
  return choiceArray[randomIndex];
};
