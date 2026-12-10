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
    description: 'When two push chains meet head-on, both pushes cancel.',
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

/** tied orthogonal pushes */
export const crossingPushStraightCases: EdgeCase[] = [
  {
    name: 'will combine if targeting the same square',
    description:
      'If both players push into the same square at the same time, the pushes add up to a diagonal.',
    board: `
      |--|--|--|--|
      |a1|a2|--|--|
      |--|b1|--|--|
      |--|--|--|--|
    `,
    orders: 'b1pN,a1pE',
    expected: `
      |--|--|a2|--|
      |a1|--|--|--|
      |--|b1|--|--|
      |--|--|--|--|
    `,
  },
  {
    name: 'will combine if targeting the same square, and continue pushing',
    description: 'The resulting diagonal push can create a new chain',
    board: `
      |--|--|--|--|
      |--|--|a3|--|
      |a1|a2|--|--|
      |--|b1|--|--|
    `,
    orders: 'b1pN,a1pE',
    expected: `
      |--|--|--|a3|
      |--|--|a2|--|
      |a1|--|--|--|
      |--|b1|--|--|
    `,
  },
  {
    name: 'will cancel if chains try to push to same square',
    description:
      'Chains that meet at the same square at the same time are also canceled.',
    board: `
    |--|--|a1|--|
    |--|--|a2|--|
    |b1|b2|--|--|
    |--|--|--|--|
  `,
    orders: 'a1pS,b1pE',
    expected: `
    |--|--|a1|--|
    |--|--|a2|--|
    |b1|b2|--|--|
    |--|--|--|--|
  `,
  },
  // // TODO: implement
  {
    name: 'will cancel if chains try to push to same occupied square',
    description:
      'Chains that meet at the same square at the same time are also canceled.',
    board: `
    |--|--|a1|--|
    |--|--|a2|--|
    |b1|b2|b3|--|
    |--|--|--|--|
  `,
    orders: 'a1pS,b1pE',
    expected: `
    |--|--|a1|--|
    |--|--|a2|--|
    |b1|b2|--|--|
    |--|--|--|b3|
  `,
  },
  {
    name: 'will cancel whole chains if they collide mid-chain',
    description:
      'When the fronts of two chains collide, every piece behind them is stopped too.',
    board: `
      |a1|a2|a3|--|
      |--|--|--|b3|
      |--|--|--|b2|
      |--|--|--|b1|
    `,
    orders: 'a1pE,b1pN',
    expected: `
      |a1|a2|a3|--|
      |--|--|--|b3|
      |--|--|--|b2|
      |--|--|--|b1|
    `,
  },
  {
    name: 'will combine mid-chain without moving the pieces behind',
    description:
      'Chains that meet at an occupied square combine on its piece; the pieces behind the meeting point stay put.',
    board: `
      |a1|a2|a3|a4|
      |--|--|--|b3|
      |--|--|--|b2|
      |--|--|--|b1|
    `,
    orders: 'a1pE,b1pN',
    expected: `
      |a1|a2|a3|--|
      |--|--|--|b3|
      |--|--|--|b2|
      |--|--|--|b1|
    `,
  },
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
    name: 'one chain intersects the other, p1',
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
    name: 'one chain intersects the other, p2',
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

export const crossingPushDiagonalCases: EdgeCase[] = [
  {
    name: 'will combine into a straight push',
    // description:
    //   'If both players push into the same square at the same time, both pushes cancel.',
    board: `
      |--|--|--|--|
      |a1|--|--|--|
      |--|a2|--|--|
      |b1|--|--|--|
    `,
    orders: 'b1pNE,a1pSE',
    expected: `
      |--|--|--|--|
      |a1|--|--|--|
      |--|--|a2|--|
      |b1|--|--|--|
    `,
  },
  {
    name: 'will combine into a straight push, and continue pushing',
    // description:
    //   'If both players push into the same square at the same time, both pushes cancel.',
    board: `
      |--|--|--|--|
      |a1|--|--|--|
      |--|a2|a3|--|
      |b1|--|--|--|
    `,
    orders: 'b1pNE,a1pSE',
    expected: `
      |--|--|--|--|
      |a1|--|--|--|
      |--|--|a2|a3|
      |b1|--|--|--|
    `,
  },
  {
    name: 'can push into a vacated square',
    description: 'A piece can be pushed out of a diagonal push chain as well.',
    board: `
      |a1|--|--|--|
      |--|b2|--|--|
      |--|--|b3|--|
      |--|b1|--|--|
    `,
    orders: 'b1pNE,a1pSE',
    expected: `
      |a1|--|--|--|
      |--|--|--|b3|
      |--|--|b2|--|
      |--|b1|--|--|
    `,
  },
];

export const edgeCaseGroups: EdgeCaseGroup[] = [
  { title: 'Opposed pushes', cases: opposedPushCases },
  { title: 'Crossing straight pushes', cases: crossingPushStraightCases },
  { title: 'Crossing diagonal pushes', cases: crossingPushDiagonalCases },
];
