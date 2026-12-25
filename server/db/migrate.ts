import type { QueryInterface, Sequelize } from 'sequelize';
import { SequelizeStorage, Umzug } from 'umzug';

import { migrations } from './migrations';

export type MigrationContext = QueryInterface;

/**
 * Schema changes that sync() can't make, such as new columns on an existing
 * table. sync() still creates tables, so on a fresh database the models
 * already match and migrations must cope with that. Which migrations have run
 * is recorded in the SequelizeMeta table.
 */
export const createMigrator = (sequelize: Sequelize) =>
  new Umzug<MigrationContext>({
    migrations,
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize }),
    logger: console,
  });

export const runMigrations = async (sequelize: Sequelize) => {
  const applied = await createMigrator(sequelize).up();
  if (applied.length) {
    console.log(`Ran migrations: ${applied.map((m) => m.name).join(', ')}`);
  }
};
