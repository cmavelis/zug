import { DataTypes, Sequelize } from 'sequelize';
import { DATABASE_URL } from './databaseUrl';
import { runMigrations } from './migrate';
import { ObservablePostgresStore } from './observableStore';

export const sequelize = new Sequelize(DATABASE_URL, {
  dialect: 'postgres',
  logging: false,
});
export const db = new ObservablePostgresStore(DATABASE_URL, {
  dialect: 'postgres',
  logging: false,
});

export const Match = db.sequelize.model('Match');

export const User = sequelize.define('User', {
  id: {
    type: DataTypes.UUID,
    primaryKey: true,
    defaultValue: DataTypes.UUIDV4,
  },
  name: { type: DataTypes.STRING, allowNull: false, unique: true },
  clerkId: { type: DataTypes.STRING, unique: true, allowNull: true },
  isGuest: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  // Where each kind of notification goes; see server/notificationPreferences.ts.
  // Columns added after launch need a migration too: server/db/migrations.
  // null: never chosen, so resolveTurnChannel picks
  notifyTurn: { type: DataTypes.STRING, allowNull: true },
  notifyDigest: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'off',
  },
  lastDigestOn: { type: DataTypes.DATEONLY, allowNull: true },
});

export const UserMatch = sequelize.define('UserMatch', {
  MatchId: {
    type: DataTypes.INTEGER,
    references: {
      model: Match,
      key: 'id',
    },
  },
  UserId: {
    type: DataTypes.UUIDV4,
    references: {
      model: User,
      key: 'id',
    },
  },
  lastPoke: { type: DataTypes.DATE, allowNull: true },
});

// one row per browser/device a user has enabled push notifications on
export const PushSubscription = sequelize.define('PushSubscription', {
  id: {
    type: DataTypes.UUID,
    primaryKey: true,
    defaultValue: DataTypes.UUIDV4,
  },
  endpoint: { type: DataTypes.TEXT, allowNull: false, unique: true },
  p256dh: { type: DataTypes.STRING, allowNull: false },
  auth: { type: DataTypes.STRING, allowNull: false },
});
User.hasMany(PushSubscription, { onDelete: 'CASCADE' });
PushSubscription.belongsTo(User);

// practice games against the bot run client-side; this just records them.
// createdAt = started; UserId is null for anonymous players
export const BotMatch = sequelize.define('BotMatch', {
  id: {
    type: DataTypes.UUID,
    primaryKey: true,
    defaultValue: DataTypes.UUIDV4,
  },
  level: { type: DataTypes.STRING, allowNull: false },
  pointsToWin: { type: DataTypes.INTEGER, allowNull: false },
  finishedAt: { type: DataTypes.DATE, allowNull: true },
  // 0 = human, 1 = bot, -1 = tie
  winner: { type: DataTypes.INTEGER, allowNull: true },
  score: { type: DataTypes.JSON, allowNull: true },
});
User.hasMany(BotMatch, { onDelete: 'SET NULL' });
BotMatch.belongsTo(User);

Match.belongsToMany(User, { through: UserMatch });
User.belongsToMany(Match, { through: UserMatch });
// connect() creates the Games table, which other tables and migrations need
export const dbInitialized = db
  .connect()
  .then(() => sequelize.sync())
  .then(async () => {
    console.log('All models synced!');
    await runMigrations(sequelize);
    return true;
  })
  .catch((e) => {
    console.error(e);
    return false;
  });
