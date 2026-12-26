import type { MigrationParams } from 'umzug';
import type { MigrationContext } from '../migrate';

// What the match list shows from `state`. Reading these out of `state` for
// every match is slow: it holds the whole game history, often several times
// over. Generated columns are filled in by Postgres, for existing rows and
// on every write, so nothing in the app has to keep them up to date.
const columns = {
  score: `"state"->'G'->'score'`,
  turn: `"state"->'ctx'->'turn'`,
  activePlayers: `"state"->'ctx'->'activePlayers'`,
};

export const up = async ({
  context: queryInterface,
}: MigrationParams<MigrationContext>) => {
  // bgio-postgres owns this table, so sync() never creates it with these
  // columns. Fails if the table is missing, which leaves this pending.
  // One statement, so the table is only locked and rewritten once.
  const additions = Object.entries(columns).map(
    ([name, expression]) =>
      `ADD COLUMN IF NOT EXISTS "${name}" json GENERATED ALWAYS AS (${expression}) STORED`,
  );
  await queryInterface.sequelize.query(
    `ALTER TABLE "Games" ${additions.join(', ')}`,
  );
};

export const down = async ({
  context: queryInterface,
}: MigrationParams<MigrationContext>) => {
  const removals = Object.keys(columns).map(
    (name) => `DROP COLUMN IF EXISTS "${name}"`,
  );
  await queryInterface.sequelize.query(
    `ALTER TABLE "Games" ${removals.join(', ')}`,
  );
};
