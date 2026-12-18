import { koaBody } from 'koa-body';

import { NotificationPreference, PushSubscription } from './db';
import {
  discordAvailable,
  discordInviteUrl,
  isInBotServer,
} from './discordBot';
import type { EmailProvider } from './email/types';
import {
  getDiscordId,
  getVerifiedEmail,
  type ClerkUsers,
} from './email/userDigest';
import {
  getChoiceError,
  resolveDigestChannel,
  resolveTurnChannel,
  type ChannelStatus,
  type Slot,
} from './notificationPreferences';
import { pushEnabled } from './push';

interface NotificationRouteDeps {
  emailProvider: EmailProvider | null;
  clerkClient: ClerkUsers;
  getUserFromAuthHeader: (authHeader?: string) => Promise<any>;
}

interface PreferenceUser {
  id: string;
  clerkId?: string | null;
}

export const createPreferenceReader = ({
  emailProvider,
  clerkClient,
}: Omit<NotificationRouteDeps, 'getUserFromAuthHeader'>) => {
  /** What each channel needs, for this user. Guests have no Clerk account. */
  const getChannelStatus = async (
    user: PreferenceUser,
  ): Promise<ChannelStatus> => {
    const clerkUser = user.clerkId
      ? await clerkClient.users.getUser(user.clerkId)
      : null;
    const discordId = getDiscordId(clerkUser);
    return {
      app: {
        available: pushEnabled,
        devices: await PushSubscription.count({ where: { UserId: user.id } }),
      },
      discord: {
        available: discordAvailable,
        linked: Boolean(discordId),
        inServer: Boolean(discordId) && (await isInBotServer(discordId)),
        inviteUrl: discordInviteUrl,
      },
      email: {
        available: Boolean(emailProvider),
        address: clerkUser && getVerifiedEmail(clerkUser),
      },
    };
  };

  const describe = async (user: PreferenceUser, channels?: ChannelStatus) => {
    const status = channels ?? (await getChannelStatus(user));
    const preference = await NotificationPreference.findByPk(user.id);
    return {
      account: Boolean(user.clerkId),
      turn: resolveTurnChannel(preference?.turn, {
        hasDevices: status.app.devices > 0,
        discordLinked: status.discord.linked,
      }),
      digest: resolveDigestChannel(preference?.digest),
      channels: status,
    };
  };

  return { getChannelStatus, describe };
};

export const registerNotificationRoutes = (
  router: any,
  { getUserFromAuthHeader, ...deps }: NotificationRouteDeps,
) => {
  const { getChannelStatus, describe } = createPreferenceReader(deps);

  router.get('/api/notifications/preferences', async (ctx: any) => {
    const user = await getUserFromAuthHeader(ctx.request.headers.authorization);
    if (!user) ctx.throw(401, 'Invalid authentication token');
    ctx.body = await describe(user);
  });

  // body: { turn?, digest? }; only the slots given change
  router.put('/api/notifications/preferences', koaBody(), async (ctx: any) => {
    const user = await getUserFromAuthHeader(ctx.request.headers.authorization);
    if (!user) ctx.throw(401, 'Invalid authentication token');

    const body = ctx.request.body ?? {};
    const slots = (['turn', 'digest'] as Slot[]).filter((slot) => slot in body);
    if (!slots.length) ctx.throw(400, 'Give turn or digest');

    const channels = await getChannelStatus(user);
    for (const slot of slots) {
      const error = getChoiceError(slot, body[slot], channels);
      if (error) ctx.throw(400, error);
    }

    const [preference] = await NotificationPreference.findOrCreate({
      where: { UserId: user.id },
    });
    await preference.update(
      Object.fromEntries(slots.map((slot) => [slot, body[slot]])),
    );
    ctx.body = await describe(user, channels);
  });
};
