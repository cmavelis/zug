import { DateTime } from 'luxon';
import cron from 'node-cron';
import { Op } from 'sequelize';

import { EmailPreference, User } from '../db';
import { buildDigestEmail, getWaitingMatches } from './digest';
import { EmailQuotaError, type EmailProvider } from './types';
import { createUnsubscribeToken } from './unsubscribe';

// 20:00 UTC is 3pm US Eastern in winter, 4pm in summer
const DEFAULT_DIGEST_SCHEDULE = '0 0 20 * * *';
const PAUSE_BETWEEN_SENDS_MS = 250;

export interface ClerkEmailUser {
  username: string | null;
  primaryEmailAddressId: string | null;
  emailAddresses: {
    id: string;
    emailAddress: string;
    verification: { status: string } | null;
  }[];
}

export interface ClerkUsers {
  users: { getUser(id: string): Promise<ClerkEmailUser> };
}

export const getVerifiedEmail = (clerkUser: ClerkEmailUser) => {
  const primary = clerkUser.emailAddresses.find(
    (address) => address.id === clerkUser.primaryEmailAddressId,
  );
  return primary?.verification?.status === 'verified'
    ? primary.emailAddress
    : null;
};

// Marks today's digest as sent first, so overlapping runs can't double-send
const claimToday = async (userId: string, today: string) => {
  const [claimed] = await EmailPreference.update(
    { lastDigestOn: today },
    {
      where: {
        UserId: userId,
        digestEnabled: true,
        lastDigestOn: { [Op.or]: [null, { [Op.lt]: today }] },
      },
    },
  );
  return claimed === 1;
};

interface SendDigestsOptions {
  provider: EmailProvider;
  clerkClient: ClerkUsers;
  hostUrl: string;
  now?: Date;
  pauseMs?: number;
}

export const sendDigests = async ({
  provider,
  clerkClient,
  hostUrl,
  now = new Date(),
  pauseMs = PAUSE_BETWEEN_SENDS_MS,
}: SendDigestsOptions) => {
  const today = DateTime.fromJSDate(now, { zone: 'utc' }).toISODate() as string;
  const preferences = await EmailPreference.findAll({
    where: { digestEnabled: true },
    include: [User],
  });
  const summary = { sent: 0, skipped: 0, failed: 0 };

  for (const preference of preferences) {
    const user = preference.User;
    let claimed = false;
    try {
      if (!user.clerkId) {
        summary.skipped++;
        continue;
      }
      const clerkUser = await clerkClient.users.getUser(user.clerkId);
      const to = getVerifiedEmail(clerkUser);
      const names = [user.name, clerkUser.username].filter(Boolean);
      const matches = getWaitingMatches(names, await user.getMatches(), now);
      if (!to || !matches.length) {
        summary.skipped++;
        continue;
      }

      claimed = await claimToday(user.id, today);
      if (!claimed) {
        summary.skipped++;
        continue;
      }

      const token = createUnsubscribeToken(user.id);
      await provider.send(
        buildDigestEmail({
          to,
          matches,
          hostUrl,
          unsubscribeUrl: `${hostUrl}/api/email/unsubscribe?token=${token}`,
          idempotencyKey: `digest/${user.id}/${today}`,
        }),
      );
      summary.sent++;
      if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
    } catch (error) {
      summary.failed++;
      if (claimed) {
        await EmailPreference.update(
          { lastDigestOn: preference.lastDigestOn },
          { where: { UserId: user.id } },
        ).catch(console.error);
      }
      if (error instanceof EmailQuotaError) {
        console.error('Stopping email digest run: quota reached', error);
        break;
      }
      console.error(`Email digest failed for ${user.name}:`, error);
    }
  }

  console.log(`Email digest finished via ${provider.name}:`, summary);
  return summary;
};

export const startDailyDigest = ({
  provider,
  clerkClient,
}: {
  provider: EmailProvider | null;
  clerkClient: ClerkUsers;
}) => {
  const hostUrl = process.env.HOST_URL;
  if (!provider || !hostUrl) {
    console.warn(
      'Email digest disabled: set RESEND_API_KEY and a public HOST_URL (or EMAIL_FROM)',
    );
    return;
  }
  const schedule = process.env.EMAIL_DIGEST_CRON || DEFAULT_DIGEST_SCHEDULE;
  if (!cron.validate(schedule)) {
    console.error(`Email digest disabled: invalid schedule "${schedule}"`);
    return;
  }
  cron.schedule(
    schedule,
    () => {
      sendDigests({ provider, clerkClient, hostUrl }).catch(console.error);
    },
    { timezone: 'UTC' },
  );
};
