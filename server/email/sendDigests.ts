import { DateTime } from 'luxon';
import cron from 'node-cron';
import { Op } from 'sequelize';

import { NotificationPreference, User } from '../db';
import type { PushPayload } from '../push';
import {
  buildDigestEmail,
  buildDigestPush,
  buildDigestText,
  type WaitingMatch,
} from './digest';
import { EmailQuotaError, type EmailProvider } from './types';
import {
  getDiscordId,
  getVerifiedEmail,
  prepareDigest,
  unsubscribeUrl,
  type ClerkEmailUser,
  type ClerkUsers,
} from './userDigest';

// 20:00 UTC is 3pm US Eastern in winter, 4pm in summer
const DEFAULT_DIGEST_SCHEDULE = '0 0 20 * * *';
const PAUSE_BETWEEN_SENDS_MS = 250;

// Marks today's digest as sent first, so overlapping runs can't double-send
const claimToday = async (userId: string, today: string) => {
  const [claimed] = await NotificationPreference.update(
    { lastDigestOn: today },
    {
      where: {
        UserId: userId,
        digest: { [Op.ne]: 'off' },
        lastDigestOn: { [Op.or]: [null, { [Op.lt]: today }] },
      },
    },
  );
  return claimed === 1;
};

/** How to reach each channel. A missing one skips that channel's users. */
export interface DigestSenders {
  email: EmailProvider | null;
  /** Rejects if the message wasn't delivered */
  discord: ((discordId: string, message: string) => Promise<void>) | null;
  /** Resolves to how many devices it reached */
  app: ((userId: string, payload: PushPayload) => Promise<number>) | null;
}

interface DeliveryContext {
  userId: string;
  clerkUser: ClerkEmailUser | null;
  matches: WaitingMatch[];
  hostUrl: string;
  today: string;
}

/** Sends the digest over `channel`, or null if the user can't get it there. */
const getDelivery = (
  channel: 'email' | 'discord' | 'app',
  { email, discord, app }: DigestSenders,
  { userId, clerkUser, matches, hostUrl, today }: DeliveryContext,
): (() => Promise<void>) | null => {
  switch (channel) {
    case 'email': {
      const to = clerkUser && getVerifiedEmail(clerkUser);
      if (!email || !to) return null;
      return () =>
        email.send(
          buildDigestEmail({
            to,
            matches,
            hostUrl,
            unsubscribeUrl: unsubscribeUrl(hostUrl, userId),
            idempotencyKey: `digest/${userId}/${today}`,
          }),
        );
    }
    case 'discord': {
      const discordId = getDiscordId(clerkUser);
      if (!discord || !discordId) return null;
      return () => discord(discordId, buildDigestText(matches, hostUrl));
    }
    case 'app':
      if (!app) return null;
      return async () => {
        if (!(await app(userId, buildDigestPush(matches)))) {
          throw new Error('no working app subscriptions');
        }
      };
  }
};

interface SendDigestsOptions {
  senders: DigestSenders;
  clerkClient: ClerkUsers;
  hostUrl: string;
  now?: Date;
  pauseMs?: number;
}

export const sendDigests = async ({
  senders,
  clerkClient,
  hostUrl,
  now = new Date(),
  pauseMs = PAUSE_BETWEEN_SENDS_MS,
}: SendDigestsOptions) => {
  const today = DateTime.fromJSDate(now, { zone: 'utc' }).toISODate() as string;
  const preferences = await NotificationPreference.findAll({
    where: { digest: { [Op.in]: ['email', 'discord', 'app'] } },
    include: [User],
  });
  const summary = { sent: 0, skipped: 0, failed: 0 };

  for (const preference of preferences) {
    const user = preference.User;
    const channel = preference.digest as 'email' | 'discord' | 'app';
    let claimed = false;
    try {
      const { clerkUser, matches } = await prepareDigest(
        user,
        clerkClient,
        now,
      );
      const deliver = getDelivery(channel, senders, {
        userId: user.id,
        clerkUser,
        matches,
        hostUrl,
        today,
      });
      if (!deliver || !matches.length) {
        summary.skipped++;
        continue;
      }

      claimed = await claimToday(user.id, today);
      if (!claimed) {
        summary.skipped++;
        continue;
      }

      await deliver();
      summary.sent++;
      if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
    } catch (error) {
      summary.failed++;
      if (claimed) {
        await NotificationPreference.update(
          { lastDigestOn: preference.lastDigestOn },
          { where: { UserId: user.id } },
        ).catch(console.error);
      }
      if (error instanceof EmailQuotaError) {
        // other channels don't count against the email quota
        senders.email = null;
        console.error('Email digests stopped for this run: quota reached');
        continue;
      }
      console.error(`${channel} digest failed for ${user.name}:`, error);
    }
  }

  console.log('Daily digest finished:', summary);
  return summary;
};

export const startDailyDigest = ({
  senders,
  clerkClient,
}: {
  senders: DigestSenders;
  clerkClient: ClerkUsers;
}) => {
  const hostUrl = process.env.HOST_URL;
  if (!hostUrl) {
    console.warn('Daily digest disabled: set a public HOST_URL');
    return;
  }
  const schedule = process.env.EMAIL_DIGEST_CRON || DEFAULT_DIGEST_SCHEDULE;
  if (!cron.validate(schedule)) {
    console.error(`Daily digest disabled: invalid schedule "${schedule}"`);
    return;
  }
  cron.schedule(
    schedule,
    () => {
      // a copy, because a run drops email once the quota is reached
      sendDigests({ senders: { ...senders }, clerkClient, hostUrl }).catch(
        console.error,
      );
    },
    { timezone: 'UTC' },
  );
};
