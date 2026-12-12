import {
  zb,
  validateNotation,
  getNotationFromGameState,
} from './boardNotation';
import { test, expect } from 'vitest';
import { makeTestGame, makeTestPiece } from '@/game/test-utils';

const validString = zb`
|a4|a2|a1|a3|
|--|--|--|--|
|--|--|--|--|
|b1|b3|b4|b2|
`;

const invalidCases = {
  missingDelimiter: zb`
|a4|a2|a1|a3|
|----|--|--|
|--|--|--|--|
|b1|b3|b4|b2|
`,
  invalidCellContent: zb`
|a4|c2|a1|a3|
|--|--|--|--|
|--|--|--|--|
|b1|b3|b4|b2|
`,
  invalidNumberRows: zb`
|a4|a2|a1|a3|
|--|--|--|--|
|b1|b3|b4|b2|
`,
  invalidEmptyCell: zb`
|a4|a2|a1|a3|
|==|--|--|--|
|--|--|--|--|
|b1|b3|b4|b2|
`,
};

test('should validate', () => {
  expect(validateNotation(validString)).toBe(true);
});

test.each(Object.entries(invalidCases))(
  'should invalidate %s',
  (_, stringCase: string) => {
    expect(validateNotation(stringCase)).toBe(false);
  },
);

test('should get notation from gameState', () => {
  const testPiece = makeTestPiece({
    priority: 4,
  });
  const testGame = makeTestGame({ pieces: [testPiece] });
  expect(getNotationFromGameState(testGame)).toEqual(zb`
    |a4|--|--|--|
    |--|--|--|--|
    |--|--|--|--|
    |--|--|--|--|
  `);
});
