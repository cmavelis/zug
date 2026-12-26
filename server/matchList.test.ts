import { Op } from 'sequelize';
import { describe, expect, test, vi } from 'vitest';

// keep the DB module from connecting on import
vi.mock('./db', () => ({ Match: {} }));

const { buildMatchListWhere, toListedMatch } = await import('./matchList');

describe('toListedMatch', () => {
  test('matches the boardgame.io lobby shape, without credentials', () => {
    const listed = toListedMatch({
      id: 'm1',
      gameName: 'zug',
      nextRoomID: 'm2',
      players: {
        0: { id: 0, name: 'alice', credentials: 'secret', isConnected: true },
        1: { id: 1 },
      },
      createdAt: new Date(1000),
      updatedAt: new Date(2000),
      score: { 0: 1, 1: 2 },
      turn: 3,
      activePlayers: null,
    });

    expect(listed).toEqual({
      matchID: 'm1',
      gameName: 'zug',
      nextMatchID: 'm2',
      players: [{ id: 0, name: 'alice', isConnected: true }, { id: 1 }],
      createdAt: 1000,
      updatedAt: 2000,
      score: { 0: 1, 1: 2 },
      turn: 3,
      activePlayers: null,
    });
  });
});

describe('buildMatchListWhere', () => {
  test.each([
    ['no filters', {}, []],
    [
      'finished matches',
      { isGameover: 'true' },
      [{ gameover: { [Op.ne]: null } }],
    ],
    [
      'unfinished matches',
      { isGameover: 'False' },
      [{ gameover: { [Op.is]: null } }],
    ],
    [
      'a date range',
      { updatedBefore: '20', updatedAfter: ['10', '15'] },
      [{ updatedAt: { [Op.lt]: 20 } }, { updatedAt: { [Op.gt]: 10 } }],
    ],
    ['invalid values', { isGameover: 'x', updatedBefore: 'x' }, []],
  ])('%s', (_name, query, expected) => {
    expect(buildMatchListWhere('zug', query)).toEqual({
      [Op.and]: [
        { gameName: 'zug' },
        { unlisted: { [Op.not]: true } },
        ...expected,
      ],
    });
  });
});
