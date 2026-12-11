/**
 * Global vitest setup: custom matchers.
 * Registered via `test.setupFiles` in vite.config.ts.
 */
import { expect } from 'vitest';
import type { GameState } from '@/game/Game';
import {
  getNotationFromGameState,
  prettyBoard,
} from '@/game/zugzwang/boardNotation';

declare module 'vitest' {
  interface Assertion {
    /**
     * Compares a GameState's board against expected notation (flat or
     * multi-line), showing a grid diff on failure.
     */
    toEqualBoard(expected: string): void;
  }
}

expect.extend({
  toEqualBoard(received: GameState, expected: string) {
    const actualBoard = prettyBoard(getNotationFromGameState(received));
    const expectedBoard = prettyBoard(expected);
    return {
      pass: actualBoard === expectedBoard,
      message: () => `expected boards ${this.isNot ? 'not ' : ''}to be equal`,
      actual: actualBoard,
      expected: expectedBoard,
    };
  },
});
