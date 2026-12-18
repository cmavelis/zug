// npm run db:migrate -- <up|down|pending|executed> (see --help)
import { Sequelize } from 'sequelize';

import { DATABASE_URL } from './databaseUrl';
import { createMigrator } from './migrate';

const sequelize = new Sequelize(DATABASE_URL, {
  dialect: 'postgres',
  logging: false,
});

try {
  await createMigrator(sequelize).runAsCLI();
} finally {
  await sequelize.close();
}
