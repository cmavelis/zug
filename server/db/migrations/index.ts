import type { RunnableMigration } from 'umzug';

import type { MigrationContext } from '../migrate';
import * as userNotificationColumns from './2026-12-18-user-notification-columns';
import * as matchListColumns from './2026-12-26-match-list-columns';

// Run in this order. Name files by date and add each one here; never rename
// or edit one that has run in production, write a new one instead.
const files: Record<
  string,
  Omit<RunnableMigration<MigrationContext>, 'name'>
> = {
  '2026-12-18-user-notification-columns': userNotificationColumns,
  '2026-12-26-match-list-columns': matchListColumns,
};

export const migrations: RunnableMigration<MigrationContext>[] = Object.entries(
  files,
).map(([name, migration]) => ({ name, ...migration }));
