// Where each kind of notification goes. A user picks one channel per slot.
export const TURN_CHANNELS = ['app', 'discord', 'off'] as const;
export const DIGEST_CHANNELS = ['app', 'discord', 'email', 'off'] as const;

export type TurnChannel = (typeof TURN_CHANNELS)[number];
export type DigestChannel = (typeof DIGEST_CHANNELS)[number];
export type Slot = 'turn' | 'digest';

export interface ChannelStatus {
  app: { available: boolean; devices: number };
  discord: {
    available: boolean;
    linked: boolean;
    inServer: boolean;
    inviteUrl: string | null;
  };
  email: { available: boolean; address: string | null };
}

/**
 * Users who never chose keep the old behavior, minus the duplicates: app
 * notifications if they've set up a device, otherwise Discord if linked.
 */
export const resolveTurnChannel = (
  stored: string | null | undefined,
  {
    hasDevices,
    discordLinked,
  }: { hasDevices: boolean; discordLinked: boolean },
): TurnChannel => {
  if (TURN_CHANNELS.includes(stored as TurnChannel)) {
    return stored as TurnChannel;
  }
  if (hasDevices) return 'app';
  return discordLinked ? 'discord' : 'off';
};

export const resolveDigestChannel = (
  stored: string | null | undefined,
): DigestChannel =>
  DIGEST_CHANNELS.includes(stored as DigestChannel)
    ? (stored as DigestChannel)
    : 'off';

/** Why `channel` can't be chosen for `slot` right now, or null if it can. */
export const getChoiceError = (
  slot: Slot,
  channel: unknown,
  status: ChannelStatus,
): string | null => {
  const allowed: readonly string[] =
    slot === 'turn' ? TURN_CHANNELS : DIGEST_CHANNELS;
  if (typeof channel !== 'string' || !allowed.includes(channel)) {
    return channel === 'email'
      ? 'Email is only for the daily digest'
      : `${slot} must be one of: ${allowed.join(', ')}`;
  }

  switch (channel) {
    case 'app':
      if (!status.app.available) return 'App notifications are not available';
      if (!status.app.devices) {
        return 'Turn on app notifications on a device first';
      }
      return null;
    case 'discord':
      if (!status.discord.available) return 'Discord is not available';
      if (!status.discord.linked) return 'Connect your Discord account first';
      if (!status.discord.inServer) return 'Join the zug Discord server first';
      return null;
    case 'email':
      if (!status.email.available) return 'Email is not available';
      if (!status.email.address) {
        return 'A verified email address is required';
      }
      return null;
    default:
      return null;
  }
};
