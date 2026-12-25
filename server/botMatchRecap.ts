import { Op } from 'sequelize';
import { BotMatch, User } from './db';

export interface RecapBotMatch {
  playerName: string | null;
  level: string;
  finished: boolean;
  // 0 = human, 1 = bot, -1 = tie
  winner: number | null;
}

const MAX_PLAYERS_LISTED = 20;

/** Discord message summarizing bot matches started in the recap window */
export const formatBotMatchRecap = (matches: RecapBotMatch[]) => {
  if (!matches.length) return 'Bot games, last 24h: none played.';

  const finishedCount = matches.filter((m) => m.finished).length;
  const lines = [
    `Bot games, last 24h: ${matches.length} started, ${finishedCount} finished`,
  ];

  const byPlayer = new Map<string, RecapBotMatch[]>();
  for (const match of matches) {
    const name = match.playerName ?? '(anonymous)';
    byPlayer.set(name, [...(byPlayer.get(name) ?? []), match]);
  }

  const players = [...byPlayer.entries()].sort(
    ([nameA, a], [nameB, b]) =>
      b.length - a.length || nameA.localeCompare(nameB),
  );
  for (const [name, games] of players.slice(0, MAX_PLAYERS_LISTED)) {
    const count = (winner: number) =>
      games.filter((g) => g.finished && g.winner === winner).length;
    const unfinished = games.filter((g) => !g.finished).length;
    const levels = [...new Set(games.map((g) => g.level))].join('/');
    lines.push(
      `• ${name}: ${games.length} (${levels}) — ${count(0)}W ${count(
        1,
      )}L ${count(-1)}T${unfinished ? `, ${unfinished} unfinished` : ''}`,
    );
  }
  if (players.length > MAX_PLAYERS_LISTED) {
    lines.push(`…and ${players.length - MAX_PLAYERS_LISTED} more players`);
  }

  return lines.join('\n');
};

export const getBotMatchRecap = async (now = new Date()) => {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const rows = await BotMatch.findAll({
    where: { createdAt: { [Op.gte]: since } },
    include: [{ model: User, attributes: ['name'] }],
  });
  return formatBotMatchRecap(
    rows.map((row) => ({
      playerName: row.User?.name ?? null,
      level: row.level,
      finished: Boolean(row.finishedAt),
      winner: row.winner,
    })),
  );
};
