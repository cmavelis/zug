import { describe, expect, it } from 'vitest';
import {
  getChoiceError,
  resolveDigestChannel,
  resolveTurnChannel,
  type ChannelStatus,
} from './notificationPreferences';

const ready: ChannelStatus = {
  app: { available: true, devices: 1 },
  discord: { available: true, linked: true, inServer: true, inviteUrl: null },
  email: { available: true, address: 'ana@zug.test' },
};

const statusWith = (overrides: {
  [K in keyof ChannelStatus]?: Partial<ChannelStatus[K]>;
}): ChannelStatus => ({
  app: { ...ready.app, ...overrides.app },
  discord: { ...ready.discord, ...overrides.discord },
  email: { ...ready.email, ...overrides.email },
});

describe('resolveTurnChannel', () => {
  it.each([
    ['discord', { hasDevices: true, discordLinked: true }, 'discord'],
    ['off', { hasDevices: true, discordLinked: true }, 'off'],
    [null, { hasDevices: true, discordLinked: true }, 'app'],
    [null, { hasDevices: false, discordLinked: true }, 'discord'],
    [null, { hasDevices: false, discordLinked: false }, 'off'],
    ['email', { hasDevices: true, discordLinked: false }, 'app'],
  ] as const)('stored %s with %o is %s', (stored, context, expected) => {
    expect(resolveTurnChannel(stored, context)).toBe(expected);
  });
});

describe('resolveDigestChannel', () => {
  it.each([
    ['email', 'email'],
    [null, 'off'],
    ['carrier pigeon', 'off'],
  ])('stored %s is %s', (stored, expected) => {
    expect(resolveDigestChannel(stored)).toBe(expected);
  });
});

describe('getChoiceError', () => {
  it.each([
    ['turn', 'app'],
    ['turn', 'discord'],
    ['turn', 'off'],
    ['digest', 'app'],
    ['digest', 'discord'],
    ['digest', 'email'],
    ['digest', 'off'],
  ] as const)('allows %s → %s when the channel is ready', (slot, channel) => {
    expect(getChoiceError(slot, channel, ready)).toBeNull();
  });

  it.each([
    ['turn', 'email', ready, 'Email is only for the daily digest'],
    ['turn', 'sms', ready, 'turn must be one of: app, discord, off'],
    ['digest', undefined, ready, 'digest must be one of'],
    [
      'turn',
      'app',
      statusWith({ app: { devices: 0 } }),
      'Turn on app notifications on a device first',
    ],
    ['turn', 'app', statusWith({ app: { available: false } }), 'not available'],
    [
      'turn',
      'discord',
      statusWith({ discord: { linked: false } }),
      'Connect your Discord account first',
    ],
    [
      'digest',
      'discord',
      statusWith({ discord: { inServer: false } }),
      'Join the zug Discord server first',
    ],
    [
      'digest',
      'email',
      statusWith({ email: { address: null } }),
      'verified email address',
    ],
    [
      'digest',
      'email',
      statusWith({ email: { available: false } }),
      'not available',
    ],
  ] as const)('refuses %s → %s', (slot, channel, status, message) => {
    expect(getChoiceError(slot, channel, status)).toContain(message);
  });

  it('always allows off', () => {
    const nothingReady = statusWith({
      app: { available: false, devices: 0 },
      discord: { available: false, linked: false, inServer: false },
      email: { available: false, address: null },
    });
    expect(getChoiceError('turn', 'off', nothingReady)).toBeNull();
    expect(getChoiceError('digest', 'off', nothingReady)).toBeNull();
  });
});
