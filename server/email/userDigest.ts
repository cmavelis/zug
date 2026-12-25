import {
  buildDigestEmail,
  getWaitingMatches,
  type DigestMatch,
} from './digest';
import type { EmailProvider } from './types';
import { createUnsubscribeToken } from './unsubscribe';

export interface ClerkEmailUser {
  username: string | null;
  primaryEmailAddressId: string | null;
  emailAddresses: {
    id: string;
    emailAddress: string;
    verification: { status: string } | null;
  }[];
  externalAccounts?: { provider: string; externalId: string }[];
}

export interface ClerkUsers {
  users: { getUser(id: string): Promise<ClerkEmailUser> };
}

export interface DigestUser {
  id: string;
  name: string;
  clerkId?: string | null;
  getMatches(): Promise<DigestMatch[]>;
}

export const getVerifiedEmail = (clerkUser: ClerkEmailUser) => {
  const primary = clerkUser.emailAddresses.find(
    (address) => address.id === clerkUser.primaryEmailAddressId,
  );
  return primary?.verification?.status === 'verified'
    ? primary.emailAddress
    : null;
};

export const getDiscordId = (clerkUser: ClerkEmailUser | null) =>
  clerkUser?.externalAccounts?.find((a) => a.provider === 'oauth_discord')
    ?.externalId ?? null;

/**
 * The user's Clerk account (null for guests) and the matches waiting on
 * their move.
 */
export const prepareDigest = async (
  user: DigestUser,
  clerkClient: ClerkUsers,
  now: Date,
) => {
  const clerkUser = user.clerkId
    ? await clerkClient.users.getUser(user.clerkId)
    : null;
  const names = [user.name, clerkUser?.username].filter(Boolean) as string[];
  return {
    clerkUser,
    matches: getWaitingMatches(names, await user.getMatches(), now),
  };
};

export const unsubscribeUrl = (hostUrl: string, userId: string) =>
  `${hostUrl}/api/email/unsubscribe?token=${createUnsubscribeToken(userId)}`;

const SAMPLE_MATCHES = [
  { id: 'sample-1', opponent: 'ana' },
  { id: 'sample-2', opponent: 'bo' },
];

/**
 * Sends the user's digest now, without counting it as today's. Uses sample
 * matches when none are waiting, so there is always something to look at.
 */
export const sendTestDigest = async ({
  provider,
  clerkClient,
  hostUrl,
  user,
  now = new Date(),
}: {
  provider: EmailProvider;
  clerkClient: ClerkUsers;
  hostUrl: string;
  user: DigestUser;
  now?: Date;
}) => {
  const { clerkUser, matches } = await prepareDigest(user, clerkClient, now);
  const to = clerkUser && getVerifiedEmail(clerkUser);
  if (!to) return null;
  const sample = !matches.length;
  const email = buildDigestEmail({
    to,
    matches: sample ? SAMPLE_MATCHES : matches,
    hostUrl,
    unsubscribeUrl: unsubscribeUrl(hostUrl, user.id),
    idempotencyKey: `test/${user.id}/${now.getTime()}`,
  });
  await provider.send({ ...email, subject: `[test] ${email.subject}` });
  return { to, sample };
};
