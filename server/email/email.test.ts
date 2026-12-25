import jwt from 'jsonwebtoken';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import {
  buildDigestEmail,
  buildDigestPush,
  buildDigestText,
  getWaitingMatches,
  type DigestMatch,
} from './digest';
import { getEmailProvider, getFromAddress } from './index';
import { createResendProvider } from './resendProvider';
import { EmailQuotaError, type EmailMessage } from './types';
import { createUnsubscribeToken, readUnsubscribeToken } from './unsubscribe';
import { getDiscordId, sendTestDigest } from './userDigest';

const now = new Date('2026-11-23T14:00:00Z');
const match = (overrides: Partial<DigestMatch> = {}): DigestMatch => ({
  id: 'm1',
  players: { 0: { name: 'ana' }, 1: { name: 'bo' } },
  state: { ctx: { activePlayers: { 0: 'planning', 1: 'resolution' } } },
  updatedAt: '2026-11-22T14:00:00Z',
  ...overrides,
});

describe('getWaitingMatches', () => {
  it('includes a match waiting on the user', () => {
    expect(getWaitingMatches(['ana'], [match()], now)).toEqual([
      { id: 'm1', opponent: 'bo' },
    ]);
  });

  it('matches a seat held under a renamed username', () => {
    expect(getWaitingMatches(['old', 'ana'], [match()], now)).toHaveLength(1);
  });

  it.each([
    ['already submitted', ['bo'], match()],
    [
      'finished',
      ['ana'],
      match({
        state: {
          ctx: { gameover: { winner: 0 }, activePlayers: { 0: 'planning' } },
        },
      }),
    ],
    [
      'no opponent yet',
      ['ana'],
      match({ players: { 0: { name: 'ana' }, 1: {} } }),
    ],
    ['stale', ['ana'], match({ updatedAt: '2026-11-01T14:00:00Z' })],
    ['not seated', ['cy'], match()],
  ])('excludes a match that is %s', (_label, names, candidate) => {
    expect(getWaitingMatches(names as string[], [candidate], now)).toEqual([]);
  });
});

describe('buildDigestText', () => {
  it('lists each match with its link', () => {
    expect(
      buildDigestText(
        [
          { id: 'm1', opponent: 'bo' },
          { id: 'a b', opponent: 'cy' },
        ],
        'https://zug.games',
      ),
    ).toBe(
      'These zug matches are waiting for your move:\n- bo: https://zug.games/match/m1\n- cy: https://zug.games/match/a%20b',
    );
  });
});

describe('buildDigestPush', () => {
  const opponents = (...names: string[]) =>
    names.map((opponent, i) => ({ id: `m${i}`, opponent }));

  it('opens the match when only one is waiting', () => {
    expect(buildDigestPush(opponents('bo'))).toEqual({
      title: 'Your move',
      body: 'Your match against bo is waiting for you',
      url: '/match/m0',
      tag: 'digest',
    });
  });

  it.each([
    [opponents('bo', 'cy'), 'Against bo, cy'],
    [opponents('bo', 'cy', 'di', 'ed', 'fa'), 'Against bo, cy, di and 2 more'],
  ])('opens the home page for several matches', (matches, body) => {
    expect(buildDigestPush(matches)).toMatchObject({
      title: `${matches.length} matches are waiting for your move`,
      body,
      url: '/',
    });
  });
});

describe('getDiscordId', () => {
  it.each([
    [null, null],
    [{ externalAccounts: [] }, null],
    [
      {
        externalAccounts: [
          { provider: 'oauth_google', externalId: 'g1' },
          { provider: 'oauth_discord', externalId: 'd1' },
        ],
      },
      'd1',
    ],
  ])('reads the Discord account from %o', (account, expected) => {
    const clerkUser = account && {
      username: 'ana',
      primaryEmailAddressId: null,
      emailAddresses: [],
      ...account,
    };
    expect(getDiscordId(clerkUser)).toBe(expected);
  });
});

describe('buildDigestEmail', () => {
  const input = {
    to: 'ana@example.com',
    hostUrl: 'https://zug.test',
    unsubscribeUrl: 'https://zug.test/api/email/unsubscribe?token=t',
    idempotencyKey: 'digest/u/2026-11-23',
  };

  it('escapes opponent names in HTML', () => {
    const { html } = buildDigestEmail({
      ...input,
      matches: [{ id: 'm1', opponent: '<img src=x>' }],
    });
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).not.toContain('<img');
  });

  it('adds one-click unsubscribe headers', () => {
    const { headers } = buildDigestEmail({
      ...input,
      matches: [{ id: 'm1', opponent: 'bo' }],
    });
    expect(headers).toEqual({
      'List-Unsubscribe': `<${input.unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
  });
});

describe('resend provider', () => {
  const message = {
    to: 'ana@example.com',
    subject: 's',
    html: '<p>h</p>',
    text: 't',
    idempotencyKey: 'key',
  };

  it('sends the expected request', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"id":"1"}'));
    const provider = createResendProvider({
      apiKey: 're_test',
      from: 'zug <a@zug.test>',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await provider.send(message);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer re_test',
      'Idempotency-Key': 'key',
    });
    expect(JSON.parse(init.body as string)).toMatchObject({
      from: 'zug <a@zug.test>',
      to: message.to,
    });
  });

  it('reports quota errors separately', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response('{"name":"daily_quota_exceeded","message":"over"}', {
          status: 429,
        }),
    );
    const provider = createResendProvider({
      apiKey: 're_test',
      from: 'a@zug.test',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(provider.send(message)).rejects.toBeInstanceOf(
      EmailQuotaError,
    );
  });
});

describe('getEmailProvider', () => {
  it('is off until configured', () => {
    expect(getEmailProvider({})).toBeNull();
  });

  it('selects resend by default', () => {
    const env = { RESEND_API_KEY: 're_test', HOST_URL: 'https://zug.games' };
    expect(getEmailProvider(env)?.name).toBe('resend');
  });

  it('rejects an unknown provider', () => {
    expect(getEmailProvider({ EMAIL_PROVIDER: 'nope' })).toBeNull();
  });
});

describe('getFromAddress', () => {
  it.each([
    ['https://zug.games', 'zug <notifications@zug.games>'],
    ['https://www.zug.games/', 'zug <notifications@zug.games>'],
    ['https://play.zug.games:8443', 'zug <notifications@play.zug.games>'],
    ['http://localhost:5173', null],
    ['http://127.0.0.1:8000', null],
    ['not a url', null],
    [undefined, null],
  ])('builds the sender from HOST_URL %s', (HOST_URL, expected) => {
    expect(getFromAddress({ HOST_URL })).toBe(expected);
  });

  it('prefers EMAIL_FROM', () => {
    const env = { HOST_URL: 'https://zug.games', EMAIL_FROM: 'a@zug.test' };
    expect(getFromAddress(env)).toBe('a@zug.test');
  });
});

describe('unsubscribe tokens', () => {
  beforeAll(() => {
    process.env.AUTH_SECRET = 'test-secret';
  });

  it('round-trips a user ID', () => {
    expect(readUnsubscribeToken(createUnsubscribeToken('user-1'))).toBe(
      'user-1',
    );
  });

  it('cannot be verified as an auth token', () => {
    const token = createUnsubscribeToken('user-1');
    expect(() => jwt.verify(token, 'test-secret')).toThrow();
  });

  it('rejects a token signed with the auth secret', () => {
    const forged = jwt.sign({ purpose: 'email-unsubscribe' }, 'test-secret', {
      subject: 'user-1',
    });
    expect(readUnsubscribeToken(forged)).toBeNull();
  });
});

describe('sendTestDigest', () => {
  beforeAll(() => {
    process.env.AUTH_SECRET = 'test-secret';
  });

  const clerkUser = (status: string) => ({
    username: 'ana',
    primaryEmailAddressId: 'e1',
    emailAddresses: [
      { id: 'e1', emailAddress: 'ana@zug.test', verification: { status } },
    ],
  });
  const send = async (matches: DigestMatch[], status = 'verified') => {
    const sent: EmailMessage[] = [];
    const result = await sendTestDigest({
      provider: { name: 'fake', send: async (m) => void sent.push(m) },
      clerkClient: { users: { getUser: async () => clerkUser(status) } },
      hostUrl: 'https://zug.games',
      user: {
        id: 'u1',
        name: 'ana',
        clerkId: 'c1',
        getMatches: async () => matches,
      },
      now,
    });
    return { result, sent };
  };

  it("sends the user's waiting matches, marked as a test", async () => {
    const { result, sent } = await send([match()]);
    expect(result).toEqual({ to: 'ana@zug.test', sample: false });
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe('[test] zug: your move against bo');
    expect(sent[0].idempotencyKey).toBe(`test/u1/${now.getTime()}`);
    expect(sent[0].headers?.['List-Unsubscribe']).toMatch(
      /^<https:\/\/zug\.games\/api\/email\/unsubscribe\?token=/,
    );
  });

  it('uses sample matches when none are waiting', async () => {
    const { result, sent } = await send([]);
    expect(result?.sample).toBe(true);
    expect(sent[0].subject).toBe(
      '[test] zug: 2 matches are waiting for your move',
    );
  });

  it('sends nothing without a verified email', async () => {
    const { result, sent } = await send([match()], 'unverified');
    expect(result).toBeNull();
    expect(sent).toHaveLength(0);
  });
});
