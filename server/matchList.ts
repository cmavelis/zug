import type { ParsedUrlQuery } from 'querystring';
import { literal, Op, type WhereOptions } from 'sequelize';
import { Match } from './db';
import type { EnhancedMatch } from './types';

const unwrapQuery = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const parseTimestamp = (value: string | string[] | undefined) => {
  const timestamp = Number.parseInt(unwrapQuery(value) ?? '', 10);
  return timestamp > 0 ? timestamp : undefined;
};

/** The same query params boardgame.io's own GET /games/:name accepts. */
export const buildMatchListWhere = (
  gameName: string,
  query: ParsedUrlQuery,
): WhereOptions => {
  const isGameover = unwrapQuery(query.isGameover)?.toLowerCase();
  const updatedBefore = parseTimestamp(query.updatedBefore);
  const updatedAfter = parseTimestamp(query.updatedAfter);

  const conditions: WhereOptions[] = [
    { gameName },
    // "is not true", so rows where it was never set are listed
    { unlisted: { [Op.not]: true } },
  ];
  if (isGameover === 'true') conditions.push({ gameover: { [Op.ne]: null } });
  if (isGameover === 'false') conditions.push({ gameover: { [Op.is]: null } });
  if (updatedBefore) {
    conditions.push({ updatedAt: { [Op.lt]: updatedBefore } });
  }
  if (updatedAfter) conditions.push({ updatedAt: { [Op.gt]: updatedAfter } });
  return { [Op.and]: conditions };
};

/** Shape a row for the public API. */
export const toListedMatch = ({
  id,
  nextRoomID,
  players,
  createdAt,
  updatedAt,
  ...row
}): EnhancedMatch => ({
  ...row,
  matchID: id,
  nextMatchID: nextRoomID,
  // credentials let anyone play as that player, so they must not be sent
  players: Object.values(players ?? {}).map(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    ({ credentials, ...publicInfo }) => publicInfo,
  ),
  createdAt: createdAt.getTime(),
  updatedAt: updatedAt.getTime(),
});

/**
 * Listed matches plus their score and turn, in a single query. Picks fields out
 * of `state` in the database because whole rows (state, log) are large.
 */
export const listMatches = async (
  gameName: string,
  query: ParsedUrlQuery,
): Promise<EnhancedMatch[]> => {
  const rows = await Match.findAll({
    attributes: [
      'id',
      'gameName',
      'players',
      'setupData',
      'gameover',
      'nextRoomID',
      'unlisted',
      'createdAt',
      'updatedAt',
      [literal(`"state"->'G'->'score'`), 'score'],
      [literal(`"state"->'ctx'->'turn'`), 'turn'],
      [literal(`"state"->'ctx'->'activePlayers'`), 'activePlayers'],
    ],
    where: buildMatchListWhere(gameName, query),
    raw: true,
  });
  return rows.map(toListedMatch);
};
