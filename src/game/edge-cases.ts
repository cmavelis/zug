/**
 * Rules edge cases, shared by `orders.test.ts` and the advanced how-to-play page.
 *
 * Each case is verified by the test suite, so anything shown to players here is
 * guaranteed to match how the game actually resolves.
 */

export interface EdgeCase {
  /** Short label; also used as the test name */
  name: string;
  /** Player-facing explanation of what happens and why. If omitted, doesn't show up on rules page */
  description?: string;
  board: string; // boardNotation
  orders: string; // orderNotation
  expected: string;
}

export interface EdgeCaseGroup {
  title: string;
  cases: EdgeCase[];
}

/** Tied pushes along the same line, toward each other */
export const opposedPushCases: EdgeCase[] = [
  {
    name: 'will cancel if opposed, none between',
    description:
      'Two pieces pushing directly into each other cancel out. Neither one moves.',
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
    description:
      'Two pushes aimed at the same piece from opposite sides cancel out. The piece in the middle stays put.',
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
    description:
      'When two push chains meet head-on, the pieces between them would swap places, so both pushes cancel.',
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
    description:
      "Opposing pushes only cancel if they collide. Here there's a gap, so a2 is pushed into the empty square.",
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
];

/** Tied pushes at right angles to each other */
export const crossingPushCases: EdgeCase[] = [
  {
    name: 'can push into a square being pushed out of',
    description:
      'A push can move a piece into a square that is being emptied by another push at the same time.',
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
    description:
      'If both players push into the same square at the same time, both pushes cancel.',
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
    description:
      "b3 is pushed into b2's path just as b2 is pushed into that square, so b2 shoves b3 along with it, off the board.",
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
    description:
      'The same thing works in either direction: a3 is pushed into the square a2 just entered, so a2 is shoved off the board.',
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
    name: 'piece pushed into second chain bumps it off board, p1',
    description:
      "a3 is in both chains. It moves with player 2's push, so player 1's chain stops there, but b2 still shoves b3 off the board.",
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
    name: 'piece pushed into second chain bumps it off board, p2',
    description:
      "a4 is in both chains. It moves with player 1's push, so player 2's chain stops there, but a3 still shoves a2 off the board.",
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
];

export const edgeCaseGroups: EdgeCaseGroup[] = [
  { title: 'Pushing head-on', cases: opposedPushCases },
  { title: 'Crossing pushes', cases: crossingPushCases },
];
