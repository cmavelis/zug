import { describe, expect, it, vi } from 'vitest';
import { InitializeGame } from 'boardgame.io/internal';
import { SimulChess, type GameState } from '@/game/Game';
import { gameSetup } from '@/game/zugzwang/gameSetup';
import { DEFAULT_ZUG_CONFIG } from '@/game/zugzwang/config';
import { stripSecrets } from '@/game/common';
import {
  ONE_PER_TURN_ORDER_TYPES,
  validateTurnEnd,
} from '@/game/zugzwang/validators';
import type { Order } from '@/game/orders';
import { chooseTurnOrders, randomPlan, type BotLevel } from '@/game/bot';

const game: any = {
  ...SimulChess,
  setup: (c: any) => gameSetup(c, { config: DEFAULT_ZUG_CONFIG }),
};
const opening = (): GameState =>
  structuredClone(InitializeGame({ game, numPlayers: 2 }).G);

const repeatedTypes = (orders: Order[]) =>
  orders
    .map((o) => o.type)
    .filter(
      (type, i, types) =>
        ONE_PER_TURN_ORDER_TYPES.has(type) && types.indexOf(type) !== i,
    );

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

  it.each(['easy', 'normal', 'hard'] as BotLevel[])(
    '%s: uses each move/push type at most once',
    (level) => {
      for (let i = 0; i < 5; i++) {
        const orders = chooseTurnOrders(stripSecrets(opening(), '1'), 1, level);
        expect(repeatedTypes(orders)).toEqual([]);
      }
    },
  );

  it('does not read the opponent orders', () => {
    const G = opening();
    // a view where player 0's orders are hidden, as the bot client sees it
    const view = stripSecrets(G, '1');
    expect(view.orders[0]).toBeUndefined();
    expect(() => chooseTurnOrders(view, 1, 'normal')).not.toThrow();
  });

  it('never uses the retired attack or defend orders', () => {
    const G = opening();
    const types = new Set<string>();
    for (let i = 0; i < 300; i++) {
      randomPlan(G, (i % 2) as 0 | 1).forEach((o) => types.add(o.type));
    }
    expect(types.has('attack')).toBe(false);
    expect(types.has('defend')).toBe(false);
    expect(types.size).toBeGreaterThan(0);
  });

  it('random plans never repeat a move/push type', () => {
    const G = opening();
    for (let i = 0; i < 300; i++) {
      const plan = randomPlan(G, (i % 2) as 0 | 1);
      expect(repeatedTypes(plan)).toEqual([]);
    }
  });

  it('thinks without console errors, and restores console.log', () => {
    const { log } = console;
    const error = vi.spyOn(console, 'error');
    chooseTurnOrders(stripSecrets(opening(), '1'), 1, 'normal');
    expect(error).not.toHaveBeenCalled();
    expect(console.log).toBe(log);
    error.mockRestore();
  });
});
