import { sample, shuffle } from 'lodash';
import fairBoards from '@/game/setup/fair-boards.json';

// fair-boards.json was generated from 2-3-4-5 starting lines. Only the relative
// order of priorities matters, so each board can be mapped onto any 4-piece start
// by rank (e.g. 2-3-4-5 -> 1-2-3-4).
const FAIR_BOARD_PRIORITIES = [2, 3, 4, 5];

export const canUseFairStartingBoard = (startingPriorities: number[]) =>
  startingPriorities.length === FAIR_BOARD_PRIORITIES.length &&
  new Set(startingPriorities).size === startingPriorities.length;

export const mapFairBoard = (
  board: number[][],
  startingPriorities: number[],
): number[][] => {
  const ranked = [...startingPriorities].sort((a, b) => a - b);
  return board.map((line) =>
    line.map((p) => ranked[FAIR_BOARD_PRIORITIES.indexOf(p)]),
  );
};

export const getFairStartingBoard = (startingPriorities: number[]) =>
  mapFairBoard(sample(fairBoards) as number[][], startingPriorities);

export const hasFirstTurnScore = (priorityList: number[]) => {
  if (priorityList[0] < priorityList[1] && priorityList[2] < priorityList[3]) {
    return true;
  }
  if (priorityList[0] > priorityList[1] && priorityList[2] > priorityList[3]) {
    return true;
  }
  return false;
};

export const getConditionalStartingBoard = (
  priorityOptions: number[],
  condition: (board: number[]) => boolean,
  maxAttempts = 1000,
) => {
  let board;
  let attempts = 0;
  while (attempts < maxAttempts) {
    board = shuffle(priorityOptions);
    if (condition(board)) {
      return board;
    }
    attempts++;
  }
  throw new Error('Could not find a valid starting board within maxAttempts');
};
