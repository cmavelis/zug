import { DataTypes } from 'sequelize';

import type { MigrationParams } from 'umzug';
import type { MigrationContext } from '../migrate';

// Where each kind of notification goes; see server/notificationPreferences.ts
const columns = {
  // null: never chosen, so resolveTurnChannel picks
  notifyTurn: { type: DataTypes.STRING, allowNull: true },
  notifyDigest: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'off',
  },
  lastDigestOn: { type: DataTypes.DATEONLY, allowNull: true },
};

const tableExists = async (queryInterface: MigrationContext, table: string) =>
  (await queryInterface.showAllTables()).includes(table);

export const up = async ({
  context: queryInterface,
}: MigrationParams<MigrationContext>) => {
  // on a fresh database sync() has already created Users with these columns
  if (!(await tableExists(queryInterface, 'Users'))) return;
  const existing = await queryInterface.describeTable('Users');
  for (const [name, definition] of Object.entries(columns)) {
    if (!(name in existing)) {
      await queryInterface.addColumn('Users', name, definition);
    }
  }
};

export const down = async ({
  context: queryInterface,
}: MigrationParams<MigrationContext>) => {
  for (const name of Object.keys(columns)) {
    await queryInterface.removeColumn('Users', name);
  }
};
