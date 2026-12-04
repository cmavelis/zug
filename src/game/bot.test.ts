import { describe, expect, it } from 'vitest';
import { InitializeGame } from 'boardgame.io/internal';
import { SimulChess, type GameState } from '@/game/Game';
import { gameSetup } from '@/game/zugzwang/gameSetup';
import { DEFAULT_ZUG_CONFIG } from '@/game/zugzwang/config';
import { stripSecrets } from '@/game/common';
import { validateTurnEnd } from '@/game/zugzwang/validators';
import { chooseTurnOrders, type BotLevel } from '@/game/bot';

const game: any = {
  ...SimulChess,
  setup: (c: any) => gameSetup(c, { config: DEFAULT_ZUG_CONFIG }),
};
const opening = (): GameState =>
  structuredClone(InitializeGame({ game, numPlayers: 2 }).G);

describe('chooseTurnOrders', () => {
  for (const level of ['easy', 'normal'] as BotLevel[]) {
    it(`${level}: produces a complete, legal turn the game accepts`, () => {
      const G = opening();
      const orders = chooseTurnOrders(stripSecrets(G, '1'), 1, level);
      G.orders[1] = orders;
      expect(orders.every((o) => o.owner === 1)).toBe(true);
      expect(validateTurnEnd(1, G.orders, G.pieces).canEndTurn).toBe(true);
    });
  }

  it('does not read the opponent orders', () => {
    const G = opening();
    // a view where player 0's orders are hidden, as the bot client sees it
    const view = stripSecrets(G, '1');
    expect(view.orders[0]).toBeUndefined();
    expect(() => chooseTurnOrders(view, 1, 'normal')).not.toThrow();
  });

  it('restores console methods after thinking', () => {
    const { log, error, trace } = console;
    chooseTurnOrders(stripSecrets(opening(), '1'), 1, 'normal');
    expect([console.log, console.error, console.trace]).toEqual([log, error, trace]);
  });
});
