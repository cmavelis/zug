import { test, expect } from 'vitest';
import {
  hasFirstTurnScore,
  getConditionalStartingBoard,
  canUseFairStartingBoard,
  mapFairBoard,
  getFairStartingBoard,
} from '@/game/setup/util';
import fairBoards from '@/game/setup/fair-boards.json';

test.each([
  { input: [1, 2, 3, 4], expected: true },
  { input: [4, 3, 2, 1], expected: true },
  { input: [1, 3, 2, 4], expected: true },
  { input: [2, 1, 4, 3], expected: true },
  { input: [2, 1, 3, 4], expected: false },
  { input: [1, 2, 4, 3], expected: false },
  { input: [2, 3, 4, 5], expected: true },
])('hasFirstTurnScore($input) returns $expected', ({ input, expected }) => {
  expect(hasFirstTurnScore(input)).toBe(expected);
});

test('getConditionalStartingBoard returns a board that meets the condition', () => {
  const priorityOptions = [1, 2, 3, 4];
  const condition = (board: number[]) =>
    board[0] < board[1] && board[2] < board[3];
  const board = getConditionalStartingBoard(priorityOptions, condition);
  expect(condition(board)).toBe(true);
  expect(board.sort()).toEqual(priorityOptions.sort());
});

test('getConditionalStartingBoard throws if no valid board is found', () => {
  const priorityOptions = [1, 2, 3, 4];
  const impossibleCondition = () => false;
  expect(() =>
    getConditionalStartingBoard(priorityOptions, impossibleCondition, 5),
  ).toThrow('Could not find a valid starting board within maxAttempts');
});

test.each([
  {
    start: [2, 3, 4, 5],
    expected: [
      [2, 5, 3, 4],
      [4, 2, 3, 5],
    ],
  },
  {
    start: [1, 2, 3, 4],
    expected: [
      [1, 4, 2, 3],
      [3, 1, 2, 4],
    ],
  },
  {
    start: [4, 1, 3, 2],
    expected: [
      [1, 4, 2, 3],
      [3, 1, 2, 4],
    ],
  },
])('mapFairBoard maps by rank onto $start', ({ start, expected }) => {
  const board = [
    [2, 5, 3, 4],
    [4, 2, 3, 5],
  ];
  expect(mapFairBoard(board, start)).toEqual(expected);
});

test.each([
  { start: [1, 2, 3, 4], expected: true },
  { start: [2, 3, 4, 5], expected: true },
  { start: [1, 2, 3], expected: false },
  { start: [1, 1, 2, 3], expected: false },
])('canUseFairStartingBoard($start) returns $expected', ({ start, expected }) => {
  expect(canUseFairStartingBoard(start)).toBe(expected);
});

test.each([[[1, 2, 3, 4]], [[2, 3, 4, 5]]])(
  'getFairStartingBoard(%j) returns a fair board',
  (start) => {
    const offset = 2 - Math.min(...start);
    for (let i = 0; i < 50; i++) {
      const board = getFairStartingBoard(start);
      const asFairBoard = board.map((line) => line.map((p) => p + offset));
      expect(fairBoards).toContainEqual(asFairBoard);
    }
  },
);
