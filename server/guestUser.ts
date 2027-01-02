import { randomUUID } from 'crypto';
import {
  DataSet,
  englishDataset,
  englishRecommendedTransformers,
  pattern,
  RegExpMatcher,
} from 'obscenity';
import type { Sequelize } from 'sequelize';

import {
  GUEST_NAME_MAX_LENGTH,
  GUEST_NAME_MIN_LENGTH,
  GUEST_NAME_PREFIX,
} from '../src/utils/guestName';

/**
 * Generates a guest username using a character (e.g., '.') not allowed by Clerk.
 * Example output: guest.abc123
 */
export function generateGuestUsername(): string {
  // Use a short UUID (first 6 chars of a v4 UUID)
  const shortId = randomUUID().slice(0, 6);
  return `${GUEST_NAME_PREFIX}${shortId}`;
}

// the English dataset covers swearing and slurs, but not these
const blockedWords = new DataSet<{ originalWord: string }>()
  .addAll(englishDataset)
  .addPhrase((phrase) =>
    phrase
      .setMetadata({ originalWord: 'nazi' })
      .addPattern(pattern`nazi`)
      .addPattern(pattern`hitler`),
  );
const profanityMatcher = new RegExpMatcher({
  ...blockedWords.build(),
  ...englishRecommendedTransformers,
});

const isProfane = (name: string) =>
  profanityMatcher.hasMatch(name) ||
  // f_u_c_k
  profanityMatcher.hasMatch(name.replace(/[-_]/g, ''));

/**
 * Checks the part of a guest's name after "guest.". Names are lowercase, so
 * the unique constraint on User.name also rules out names differing by case.
 */
export const parseGuestName = (
  input: unknown,
): { name: string } | { error: string } => {
  const suffix = typeof input === 'string' ? input.trim().toLowerCase() : '';
  if (
    suffix.length < GUEST_NAME_MIN_LENGTH ||
    suffix.length > GUEST_NAME_MAX_LENGTH
  ) {
    return {
      error: `Use ${GUEST_NAME_MIN_LENGTH} to ${GUEST_NAME_MAX_LENGTH} characters`,
    };
  }
  if (!/^[a-z0-9]+([-_][a-z0-9]+)*$/.test(suffix)) {
    return {
      error: 'Use letters and numbers, with single - or _ between them',
    };
  }
  if (isProfane(suffix)) return { error: 'Please choose a different name' };
  return { name: `${GUEST_NAME_PREFIX}${suffix}` };
};

interface GuestUser {
  id: string;
  name: string;
}

/**
 * Renames a guest and their seats. Matches store a copy of each player's name,
 * which notifications and credentials look users up by, so both must change
 * together. Rejects with SequelizeUniqueConstraintError if the name is taken.
 */
export const renameGuest = (
  sequelize: Sequelize,
  user: GuestUser,
  newName: string,
) =>
  sequelize.transaction(async (transaction) => {
    // The lock makes concurrent renames take turns, each seeing the name the
    // last one left on the seats.
    const [rows] = await sequelize.query(
      'SELECT "name" FROM "Users" WHERE "id" = :id FOR UPDATE',
      { replacements: { id: user.id }, transaction },
    );
    const oldName = (rows[0] as { name: string }).name;
    if (oldName === newName) return;

    const replacements = { id: user.id, oldName, newName };
    await sequelize.query(
      'UPDATE "Users" SET "name" = :newName, "updatedAt" = now() WHERE "id" = :id',
      { replacements, transaction },
    );
    // Changes only the name, in place, so a move or a player connecting
    // isn't overwritten. updatedAt stays: a rename isn't match activity.
    await sequelize.query(
      `UPDATE "Games" SET "players" = (
         SELECT json_object_agg(
           seat.key,
           CASE WHEN seat.value->>'name' = :oldName
             THEN jsonb_set(seat.value::jsonb, '{name}', to_jsonb(CAST(:newName AS text)))::json
             ELSE seat.value
           END
         )
         FROM json_each("Games"."players") AS seat
       )
       WHERE "id" IN (SELECT "MatchId" FROM "UserMatches" WHERE "UserId" = :id)
         AND json_typeof("players") = 'object'
         AND EXISTS (
           SELECT 1 FROM json_each("Games"."players") AS seat
           WHERE seat.value->>'name' = :oldName
         )`,
      { replacements, transaction },
    );
  });
