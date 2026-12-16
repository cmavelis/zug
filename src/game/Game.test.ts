import { describe, expect, test } from 'vitest';
import { Client } from 'boardgame.io/client';
import { SimulChess, type GObject, type ZugGameObject } from '@/game/Game';
import { gameSetup } from '@/game/zugzwang/gameSetup';
import { DEFAULT_ZUG_CONFIG } from '@/game/zugzwang/config';

const game: ZugGameObject = {
  ...SimulChess,
  setup: (ctx) => gameSetup(ctx, { config: DEFAULT_ZUG_CONFIG }),
};

const startClient = () => {
  const client = Client({ game, numPlayers: 2, playerID: '0', debug: false });
  client.start();
  return client;
};

const getG = (client: ReturnType<typeof startClient>) =>
  (client.getState() as unknown as { G: GObject }).G;

describe('addOrder', () => {
  test.each([
    'move-straight',
    'move-diagonal',
    'push-straight',
    'push-diagonal',
  ])('rejects a second %s order in the same turn', (type) => {
    const client = startClient();
    const [first, second] = getG(client).pieces.filter((p) => p.owner === 0);
    const toTarget = type.endsWith('diagonal')
      ? { x: 1, y: 1 }
      : { x: 0, y: 1 };

    client.moves.addOrder({
      sourcePieceId: first.id,
      toTarget,
      type,
      owner: 0,
    });
    client.moves.addOrder({
      sourcePieceId: second.id,
      toTarget,
      type,
      owner: 0,
    });

    expect(getG(client).orders[0].map((o) => o.sourcePieceId)).toEqual([
      first.id,
    ]);
  });
});
