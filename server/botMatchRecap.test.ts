import { describe, expect, test, vi } from 'vitest';

// the formatter is pure; keep the DB module from connecting on import
vi.mock('./db', () => ({ BotMatch: {}, User: {} }));

const { formatBotMatchRecap } = await import('./botMatchRecap');

const game = (
  playerName: string | null,
  overrides: Partial<{ level: string; finished: boolean; winner: number }> = {},
) => ({
  playerName,
  level: 'normal',
  finished: true,
  winner: 0,
  ...overrides,
});

describe('formatBotMatchRecap', () => {
  test('says when no games were played', () => {
    expect(formatBotMatchRecap([])).toBe('Bot games, last 24h: none played.');
  });

  test('summarizes totals and each player, most active first', () => {
    const recap = formatBotMatchRecap([
      game('alice', { winner: 1, level: 'hard' }),
      game('bob'),
      game('alice'),
      game('alice', { finished: false, winner: undefined }),
      game(null, { winner: -1, level: 'easy' }),
    ]);

    expect(recap).toBe(
      [
        'Bot games, last 24h: 5 started, 4 finished',
        '• alice: 3 (hard/normal) — 1W 1L 0T, 1 unfinished',
        '• (anonymous): 1 (easy) — 0W 0L 1T',
        '• bob: 1 (normal) — 1W 0L 0T',
      ].join('\n'),
    );
  });

  test('caps the player list', () => {
    const games = Array.from({ length: 25 }, (_, i) =>
      game(`p${String(i).padStart(2, '0')}`),
    );
    const lines = formatBotMatchRecap(games).split('\n');

    expect(lines).toHaveLength(22);
    expect(lines.at(-1)).toBe('…and 5 more players');
  });
});
