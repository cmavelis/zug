import 'dotenv/config';
import { randomUUID } from 'crypto';
import { createRequire } from 'module';
import path from 'path';
import * as Koa from 'koa';
import { Server, Origins } from 'boardgame.io/server';
import serve from 'koa-static';
import { koaBody } from 'koa-body';
import cron from 'node-cron';

import { decodeToken, encodeToken } from './auth';
import { type LobbyAPI } from 'boardgame.io/dist/types/src/types';
import {
  BotMatch,
  db,
  dbInitialized,
  Match,
  PushSubscription,
  sequelize,
  User,
} from './db';
import { removeOldMatches } from './db/cleanup';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { JwtPayload } from 'jsonwebtoken';
import {
  discordAvailable,
  messageDiscordUser,
  sendDiscordDM,
} from './discordBot';
import { getBotMatchRecap } from './botMatchRecap';
import {
  generateGuestUsername,
  parseGuestName,
  renameGuest,
} from './guestUser';
import { listMatches } from './matchList';
import { getPlayersEnteringPlanning } from './notifications';
import { resolveTurnChannel } from './notificationPreferences';
import { registerNotificationRoutes } from './notificationRoutes';
import { forgetMatch, isSeatVisible, reportVisibility } from './presence';
import {
  getVapidPublicKey,
  isSubscriptionJSON,
  pushEnabled,
  removeSubscription,
  saveSubscription,
  sendPushToUser,
  type PushPayload,
} from './push';
import { getEmailProvider } from './email';
import { registerEmailRoutes } from './email/routes';
import { startDailyDigest } from './email/sendDigests';
import { getDiscordId } from './email/userDigest';

// src/game uses lodash named imports, which only work when loaded as CommonJS
// TODO: switch to lodash-es
const require = createRequire(import.meta.url);
const { SimulChess } = require('../src/game/Game');

const makeMatchURL = ({ matchID }: { matchID: string }) => {
  return `${process.env.HOST_URL}/match/${matchID}`;
};

const DAY_IN_MILLISECONDS = 1000 * 60 * 60 * 24;
const POKE_TIMEOUT = DAY_IN_MILLISECONDS;

const clerkClient = createClerkClient({
  secretKey: process.env.CLERK_SECRET_KEY,
});

// digest links need HOST_URL, so email stays off without it
const emailProvider = process.env.HOST_URL ? getEmailProvider() : null;

// admin notifications (signups, daily recap) go to this Discord user
const ADMIN_DISCORD_ID = '141007914386194432'; // me :)

dbInitialized.then(() => {
  cron.schedule('0 0 0 * * *', removeOldMatches);
  startDailyDigest({
    senders: {
      email: emailProvider,
      discord: discordAvailable ? sendDiscordDM : null,
      app: pushEnabled ? sendPushToUser : null,
    },
    clerkClient,
  });
  cron.schedule(
    '0 30 9 * * *',
    async () => {
      try {
        const message = await getBotMatchRecap();
        await messageDiscordUser({ id: ADMIN_DISCORD_ID, message });
      } catch (error) {
        console.error('Bot match recap failed:', error);
      }
    },
    { timezone: 'America/Los_Angeles' },
  );
});

const getDiscordFromClerk = async (clerkUserId: string) =>
  getDiscordId(await clerkClient.users.getUser(clerkUserId));

interface PlayerNotification {
  discordMessage: string;
  push: PushPayload;
}

interface NotifiableUser {
  id: string;
  name: string;
  clerkId?: string | null;
  notifyTurn?: string | null;
}

// Send to the one channel the user chose for turn notifications
const notifyUser = async (
  user: NotifiableUser,
  notification: PlayerNotification,
  logContext: string,
) => {
  const stored = user.notifyTurn;
  const hasDevices =
    (await PushSubscription.count({ where: { UserId: user.id } })) > 0;
  // Discord is only a candidate if chosen, or as the fallback for users who never chose
  const discordId =
    user.clerkId && (stored === 'discord' || (!stored && !hasDevices))
      ? await getDiscordFromClerk(user.clerkId)
      : null;
  const channel = resolveTurnChannel(stored, {
    hasDevices,
    discordLinked: Boolean(discordId),
  });

  if (channel === 'app') {
    const pushCount = await sendPushToUser(user.id, notification.push);
    console.debug(
      pushCount
        ? `${logContext} push sent to ${user.name} on ${pushCount} device(s)`
        : `${logContext} push skipped: ${user.name} has no working subscriptions`,
    );
  } else if (channel === 'discord' && discordId) {
    await messageDiscordUser({
      id: discordId,
      message: notification.discordMessage,
    });
    console.debug(`${logContext} discord message sent to ${user.name}`);
  } else {
    console.debug(
      `${logContext} notification skipped: ${user.name} chose ${channel}${
        channel === 'discord' ? ' but has no Discord account linked' : ''
      }`,
    );
  }
};

const notifyPlayer = async (
  playerName: string,
  notification: PlayerNotification,
  logContext: string,
) => {
  if (!playerName) return;

  try {
    const user = await User.findOne({ where: { name: playerName } });
    if (!user) {
      console.debug(
        `${logContext} notification skipped: user ${playerName} not found`,
      );
      return;
    }
    await notifyUser(user, notification, logContext);
  } catch (error) {
    console.error(
      `${logContext} notification failed for ${playerName}:`,
      error,
    );
  }
};

// notify players when it's their turn or when match ends
db.onStateChange(({ matchID: id, prevState, state, players }) => {
  if (!players) return;
  const oldGameover = prevState?.ctx.gameover;
  const newGameover = state.ctx.gameover;

  // Check if game just ended
  if (!oldGameover && newGameover) {
    forgetMatch(id);
    // Game has ended, notify all players
    for (const p of [0, 1]) {
      const player = players[p];
      const otherPlayer = players[p === 0 ? 1 : 0];
      const url = makeMatchURL({ matchID: id });
      notifyPlayer(
        player.name,
        {
          discordMessage: `Your match with ${otherPlayer.name} has finished. See how it ended: ${url}`,
          push: {
            title: 'Match finished',
            body: `Your match with ${otherPlayer.name} has finished. See how it ended!`,
            url,
            tag: `match-${id}`,
          },
        },
        'match end',
      );
    }
    return; // Don't check for turn changes when game has ended
  }

  const oldActivePlayers = prevState?.ctx.activePlayers;
  const newActivePlayers = state.ctx.activePlayers;

  for (const p of getPlayersEnteringPlanning(
    oldActivePlayers,
    newActivePlayers,
  )) {
    const player = players[p];
    // a background tab stays connected, so also check the page is visible
    const isWatching = player.isConnected && isSeatVisible(id, p);
    console.debug(
      `turn change: ${player.name} connected=${
        player.isConnected
      } visible=${isSeatVisible(id, p)}`,
    );
    if (!isWatching) {
      const otherPlayer = players[p === 0 ? 1 : 0];
      const url = makeMatchURL({ matchID: id });
      notifyPlayer(
        player.name,
        {
          discordMessage: `It's your turn against ${otherPlayer.name}: \n ${url}`,
          push: {
            title: 'Your turn',
            body: `It's your turn against ${otherPlayer.name}`,
            url,
            tag: `match-${id}`,
          },
        },
        'turn change',
      );
    } else {
      console.debug(
        `player ${player.name} is watching the match, not notifying`,
      );
    }
  }
});

const verifyOptions = {
  secretKey: process.env.CLERK_SECRET_KEY,
};

const findUser = async (clerkId: string) => {
  return await User.findOne({
    where: { clerkId },
  });
};

const findOrRegisterClerkUser = async (clerkJwtPayload: JwtPayload) => {
  const clerkId = clerkJwtPayload.sub;

  let user = await findUser(clerkId);

  if (!user) {
    const clerkUser = await clerkClient.users
      .getUser(clerkId)
      .catch(console.error);
    if (!clerkUser) return null;
    const { username: name } = clerkUser;
    user = await User.create({
      name,
      clerkId,
    });
    const message = `registered new user: ${name}!`;
    await messageDiscordUser({
      id: ADMIN_DISCORD_ID,
      message,
    });
    console.log(message);
  }

  return user;
};

// Resolve the requesting user from an auth header: either a Clerk session
// token or a guest token issued by /api/guest/login.
const getUserFromAuthHeader = async (authHeader?: string) => {
  if (!authHeader) return null;
  const token = authHeader.replace(/^Bearer /, '');
  const clerkPayload = await verifyToken(token, verifyOptions).catch(
    () => null,
  );
  if (clerkPayload) return findOrRegisterClerkUser(clerkPayload);
  try {
    return await User.findByPk(decodeToken(token).credential);
  } catch {
    return null;
  }
};

// Whether a seat name belongs to this user. An account's User.name is fixed at
// registration and stays reserved, but clients join using their current Clerk
// username. Guests can rename, which renames their seats too (renameGuest).
const isUsersName = async (user, name: string) => {
  const owner = await User.findOne({ where: { name } });
  if (owner) return owner.id === user.id;
  if (!user.clerkId) return false;
  const clerkUser = await clerkClient.users.getUser(user.clerkId);
  return clerkUser.username === name;
};

// (from docs) an optional function that returns player credentials to store in the game metadata and validate against.
// If not specified, the uuid function will be used.
const generateCredentials = async (ctx) => {
  // user sends clerk session token as auth header
  const authHeader = ctx.request.headers.authorization;
  const user = await getUserFromAuthHeader(authHeader);

  if (!user) {
    ctx.throw(401, 'Invalid authentication token');
  }
  if (!(await isUsersName(user, ctx.request.body.playerName))) {
    ctx.throw(403, 'playerName does not match the authenticated user');
  }
  ctx.state.user = user;

  // this will be the playerCredential passed to `join` api middleware
  return randomUUID();
};

const authenticateCredentials = async (token, playerMetadata) => {
  try {
    const decodedToken = decodeToken(token);
    const { credential } = decodedToken;
    return credential === playerMetadata.credentials;
  } catch (error) {
    console.error(`Error: credentials did not authenticate:\n`, error, {
      playerMetadata,
    });
    return false;
  }
};

//server: : { router: Router<DefaultState, Context> }
const server = Server({
  games: [SimulChess],
  origins: [
    Origins.LOCALHOST_IN_DEVELOPMENT,
    `https://${process.env.RAILWAY_STATIC_URL}:${process.env.PORT}`,
    `https://${process.env.RAILWAY_STATIC_URL}`,
  ],
  generateCredentials,
  authenticateCredentials,
  db,
});

// Build path relative to this file
const frontEndAppBuildPath = path.resolve(import.meta.dirname, '../dist');
server.app.use(serve(frontEndAppBuildPath));

registerNotificationRoutes(server.router, {
  emailProvider,
  clerkClient,
  getUserFromAuthHeader,
});

registerEmailRoutes(server.router, {
  provider: emailProvider,
  clerkClient,
  getUserFromAuthHeader,
  hostUrl: process.env.HOST_URL,
});

server.router.post(
  '/api/guest/login',
  koaBody(),
  async (ctx: { body?: any; request?: any }) => {
    // const { username } = request.body;
    let username: string;
    let usernameUnique = false;
    while (!usernameUnique) {
      username = generateGuestUsername();
      const existingGuestUser = await User.findOne({
        where: { name: username, isGuest: true },
      });

      if (!existingGuestUser) {
        usernameUnique = true;
      }
    }
    const newGuestUser = await User.create({
      name: username,
      isGuest: true,
    }).catch((error) => {
      if (error.name === 'SequelizeUniqueConstraintError') {
        throw new Error(`Username ${username} already exists`);
      }
      throw new Error(`Failed to create guest user: ${error.message}`);
    });

    const tokenPayload = {
      credential: newGuestUser.id,
    };

    ctx.body = {
      authToken: encodeToken(tokenPayload),
      userID: username,
    };
  },
);

server.router.post(
  '/api/guest/check',
  koaBody(),
  async (ctx: { body?: any; request?: any }) => {
    const { token } = ctx.request.body;
    const decodedToken = decodeToken(token);

    const existingGuestUser = await User.findOne({
      where: { id: decodedToken.credential, isGuest: true },
    });

    let resp = 'bad';
    if (existingGuestUser) {
      resp = existingGuestUser.name;
    }
    ctx.body = {
      resp,
    };
  },
);

// body: { name }, the part after "guest."
server.router.put('/api/guest/name', koaBody(), async (ctx) => {
  const user = await getUserFromAuthHeader(ctx.request.headers.authorization);
  if (!user) {
    ctx.throw(401, 'Invalid authentication token');
  }
  if (!user.isGuest) {
    ctx.throw(403, 'Only guests can change their name here');
  }
  const parsed = parseGuestName(ctx.request.body?.name);
  if ('error' in parsed) {
    ctx.throw(400, parsed.error);
  }
  try {
    await renameGuest(sequelize, user, parsed.name);
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      ctx.throw(409, 'That name is taken');
    }
    throw error;
  }
  ctx.body = { userID: parsed.name };
});

server.router.get('/api/push/public-key', async (ctx) => {
  const publicKey = getVapidPublicKey();
  if (!publicKey) {
    ctx.throw(503, 'Push notifications are not configured');
  }
  ctx.body = { publicKey };
});

server.router.post('/api/push/subscribe', koaBody(), async (ctx) => {
  const user = await getUserFromAuthHeader(ctx.request.headers.authorization);
  if (!user) {
    ctx.throw(401, 'Not signed in');
  }
  const { subscription } = ctx.request.body ?? {};
  if (!isSubscriptionJSON(subscription)) {
    ctx.throw(400, 'Invalid push subscription');
  }
  await saveSubscription(user.id, subscription);
  ctx.status = 201;
  ctx.body = { ok: true };
});

// Sends a test notification to the caller's own devices (used by /push-test)
server.router.post('/api/push/test', async (ctx) => {
  const user = await getUserFromAuthHeader(ctx.request.headers.authorization);
  if (!user) {
    ctx.throw(401, 'Not signed in');
  }
  const sent = await sendPushToUser(user.id, {
    title: 'zug test notification',
    body: `Hi ${user.name}, push notifications are working!`,
    url: '/push-test',
    tag: 'push-test',
  });
  ctx.body = { sent };
});

server.router.post('/api/push/unsubscribe', koaBody(), async (ctx) => {
  const { endpoint } = ctx.request.body ?? {};
  if (typeof endpoint !== 'string') {
    ctx.throw(400, 'endpoint is required');
  }
  // knowing the endpoint URL is proof enough that this browser owns it
  await removeSubscription(endpoint);
  ctx.body = { ok: true };
});

// Bot (practice) match tracking. Auth is optional: anonymous games are
// recorded without a user.
server.router.post('/api/bot-matches', koaBody(), async (ctx) => {
  const { level, pointsToWin } = ctx.request.body ?? {};
  if (typeof level !== 'string' || !Number.isInteger(pointsToWin)) {
    ctx.throw(400, 'level and pointsToWin are required');
  }
  const user = await getUserFromAuthHeader(ctx.request.headers.authorization);
  const botMatch = await BotMatch.create({
    level,
    pointsToWin,
    UserId: user?.id ?? null,
  });
  console.debug(
    `bot match started: ${botMatch.id} by ${
      user?.name ?? 'anonymous'
    } (${level})`,
  );
  ctx.status = 201;
  ctx.body = { id: botMatch.id };
});

server.router.post('/api/bot-matches/:id/finish', koaBody(), async (ctx) => {
  const { winner, score } = ctx.request.body ?? {};
  if (![0, 1, -1].includes(winner)) {
    ctx.throw(400, 'winner must be 0, 1 or -1');
  }
  const botMatch = await BotMatch.findByPk(ctx.params.id).catch(() => null);
  if (!botMatch) {
    ctx.throw(404, 'Bot match not found');
  }
  if (!botMatch.finishedAt) {
    await botMatch.update({
      winner,
      score: Array.isArray(score) ? score : null,
      finishedAt: new Date(),
    });
  }
  ctx.status = 204;
});

interface MatchContext extends Koa.Context {
  body: LobbyAPI.JoinedMatch;
}
server.router.post(
  '/games/:name/:id/join',
  async (ctx: MatchContext, next: (ctx: Koa.Context) => Promise<void>) => {
    const gameName = ctx.params.name;
    const matchID = ctx.params.id;
    if (gameName !== 'zug') {
      await next(ctx);
      return;
    }
    await next(ctx);

    const body = ctx.body;
    ctx.response.body.playerCredentials = encodeToken({
      credential: body.playerCredentials,
    });
    if (body.playerID) {
      const match = await Match.findByPk(matchID);
      // awaited so the link exists before the client can request credentials
      await ctx.state.user.addMatch(match).catch(console.error);
    }
  },
);

interface MatchesContext extends Koa.Context {
  body: {
    matches: LobbyAPI.Match[];
  };
}
// Replaces boardgame.io's handler for zug, which queries once per match
server.router.get(
  '/games/:name',
  async (ctx: MatchesContext, next: (ctx: Koa.Context) => Promise<void>) => {
    const gameName = ctx.params.name;
    if (gameName !== 'zug') {
      await next(ctx);
      return;
    }
    const start = Date.now();
    const matches = await listMatches(gameName, ctx.query);
    console.debug(
      `GET /games/${gameName}: ${matches.length} matches in ${
        Date.now() - start
      }ms`,
    );
    ctx.body = { matches };
  },
);

server.router.get(
  '/games/:name/by-user/:username',
  async (ctx: MatchesContext, next: (ctx: Koa.Context) => Promise<void>) => {
    const { name: gameName, username } = ctx.params;
    if (gameName !== 'zug') {
      await next(ctx);
      return;
    }

    const existingUser = await User.findOne({
      where: { name: username },
    });
    if (!existingUser) {
      return;
    }

    const matches = await existingUser.getMatches();
    const matchesResponse = matches.map((match) => {
      const { state, id, players } = match;
      const { activePlayers } = state?.ctx || {};

      // determine if it's their turn
      let yourTurn = null;
      if (activePlayers) {
        const playerIndex = Object.values(players).findIndex(
          (player) => player.name === username,
        );
        yourTurn = activePlayers[playerIndex] === 'planning';
      }
      return {
        id,
        activePlayers: state.ctx.activePlayers,
        yourTurn,
      };
    });

    ctx.body = { matches: matchesResponse };
  },
);

// Re-issue match credentials to a user who already joined, e.g. when they
// open the match on a different device than the one they joined from.
server.router.post('/games/:name/:id/credentials', async (ctx) => {
  const matchID = ctx.params.id;
  const user = await getUserFromAuthHeader(ctx.request.headers.authorization);
  if (!user) {
    ctx.throw(401, 'Invalid authentication token');
  }

  const { metadata } = await db.fetch(matchID, { metadata: true });
  if (!metadata) {
    ctx.throw(404, 'Match ' + matchID + ' not found');
  }

  // a matching name alone isn't proof: the user must have joined this match
  if (!(await user.hasMatch(matchID))) {
    ctx.throw(403, 'User is not a player in this match');
  }
  let playerEntry;
  for (const entry of Object.entries(metadata.players)) {
    if (entry[1].name && (await isUsersName(user, entry[1].name))) {
      playerEntry = entry;
      break;
    }
  }
  if (!playerEntry) {
    ctx.throw(403, 'User is not a player in this match');
  }
  const [playerID, player] = playerEntry;
  if (!player.credentials) {
    ctx.throw(404, 'No credentials found for player ' + playerID);
  }

  ctx.body = {
    playerID,
    playerCredentials: encodeToken({ credential: player.credentials }),
  };
});

// Match pages report whether they're visible, so turn notifications can skip
// players who are looking at the match but still reach background tabs.
server.router.post('/games/:name/:id/visibility', koaBody(), async (ctx) => {
  const matchID = ctx.params.id;
  const { playerID, credentials, tabID, visible } = ctx.request.body ?? {};
  const seat = Number(playerID);
  if (
    ![0, 1].includes(seat) ||
    typeof credentials !== 'string' ||
    typeof tabID !== 'string' ||
    typeof visible !== 'boolean'
  ) {
    ctx.throw(400, 'playerID, credentials, tabID and visible are required');
  }

  const { metadata } = await db.fetch(matchID, { metadata: true });
  const player = metadata?.players[seat];
  if (!player || !(await authenticateCredentials(credentials, player))) {
    ctx.throw(403, 'Invalid credentials for this seat');
  }

  reportVisibility(matchID, seat, tabID, visible);
  console.debug(
    `visibility: match ${matchID} seat ${seat} tab ${tabID} ${
      visible ? 'watching' : 'not watching'
    }`,
  );
  ctx.status = 204;
});

server.router.post('/games/:name/:id/poke', koaBody(), async (ctx) => {
  const matchID = ctx.params.id;
  const playerID = ctx.request.body.playerID;
  if (typeof playerID === 'undefined' || playerID === null) {
    ctx.throw(400, 'playerID is required');
  }

  const match = await Match.findByPk(matchID);

  if (!match) {
    ctx.throw(404, 'Match ' + matchID + ' not found');
  }

  if (!match.players[playerID]) {
    ctx.throw(404, 'Player ' + playerID + ' not found');
  }
  const playerUserName = match.players[playerID].name;
  if (!playerUserName) {
    ctx.throw(404, 'Player ' + playerID + ' not available');
  }
  const users = await match.getUsers({ where: { name: playerUserName } });
  const user = users[0];

  if (!user) {
    ctx.throw(
      404,
      'User ' + playerUserName + ' not found associated with match',
    );
  }

  const userMatch = user.UserMatch;
  if (!userMatch) {
    ctx.throw(404);
  }
  const { lastPoke } = userMatch;
  const lastPokeDate = new Date(lastPoke);
  const nowDate = new Date();

  if (!lastPoke || nowDate - lastPokeDate > POKE_TIMEOUT) {
    const url = makeMatchURL({ matchID });
    await notifyUser(
      user,
      {
        discordMessage: `Your opponent is reminding you to make a move! ${url}`,
        push: {
          title: 'Your move!',
          body: 'Your opponent is reminding you to make a move',
          url,
          tag: `match-${matchID}`,
        },
      },
      'poke',
    ).catch((error) => console.error(`poke failed for ${user.name}:`, error));

    userMatch.lastPoke = sequelize.literal('CURRENT_TIMESTAMP');
    userMatch.save();
    ctx.status = 200;
  } else {
    ctx.body = { error: 'Cannot poke again yet' };
  }
});

// don't take requests until migrations have run
await dbInitialized;
server.run(Number(process.env.PORT) || 8000, () => {
  server.app.use(
    async (ctx: any, next: any) =>
      await serve(frontEndAppBuildPath)(
        Object.assign(ctx, { path: 'index.html' }),
        next,
      ),
  );
});
