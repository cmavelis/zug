import { koaBody } from 'koa-body';

import { EmailPreference } from '../db';
import { EmailQuotaError, type EmailProvider } from './types';
import { readUnsubscribeToken } from './unsubscribe';
import {
  getVerifiedEmail,
  sendTestDigest,
  type ClerkUsers,
} from './userDigest';

interface EmailRouteDeps {
  provider: EmailProvider | null;
  clerkClient: ClerkUsers;
  getUserFromAuthHeader: (authHeader?: string) => Promise<any>;
  hostUrl?: string;
}

// test emails count against the provider's daily quota
const TEST_EMAIL_COOLDOWN_MS = 60 * 1000;

const page = (message: string, form = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>zug email</title></head><body style="font-family:sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem"><p>${message}</p>${form}</body></html>`;

export const registerEmailRoutes = (
  router: any,
  { provider, clerkClient, getUserFromAuthHeader, hostUrl }: EmailRouteDeps,
) => {
  const lastTestSent = new Map<string, number>();

  const getAddress = async (user: { clerkId?: string | null }) =>
    user.clerkId
      ? getVerifiedEmail(await clerkClient.users.getUser(user.clerkId))
      : null;

  router.get('/api/email/preferences', async (ctx: any) => {
    const user = await getUserFromAuthHeader(ctx.request.headers.authorization);
    if (!user) ctx.throw(401, 'Invalid authentication token');

    const preference = await EmailPreference.findByPk(user.id);
    ctx.body = {
      available: Boolean(provider),
      digestEnabled: Boolean(preference?.digestEnabled),
      email: await getAddress(user),
    };
  });

  router.put('/api/email/preferences', koaBody(), async (ctx: any) => {
    const user = await getUserFromAuthHeader(ctx.request.headers.authorization);
    if (!user) ctx.throw(401, 'Invalid authentication token');
    if (!provider) ctx.throw(503, 'Email is not available');

    const { digestEnabled } = ctx.request.body;
    if (typeof digestEnabled !== 'boolean') {
      ctx.throw(400, 'digestEnabled must be a boolean');
    }
    const email = await getAddress(user);
    if (digestEnabled && !email) {
      ctx.throw(400, 'A verified email address is required');
    }

    await EmailPreference.upsert({ UserId: user.id, digestEnabled });
    ctx.body = { available: true, digestEnabled, email };
  });

  // Sends the caller their digest now, so they don't have to wait for the
  // daily run. Doesn't count as today's digest.
  router.post('/api/email/test', async (ctx: any) => {
    const user = await getUserFromAuthHeader(ctx.request.headers.authorization);
    if (!user) ctx.throw(401, 'Invalid authentication token');
    if (!provider || !hostUrl) ctx.throw(503, 'Email is not available');

    const last = lastTestSent.get(user.id) ?? 0;
    if (Date.now() - last < TEST_EMAIL_COOLDOWN_MS) {
      ctx.throw(429, 'Wait a minute before sending another test email');
    }
    // set before sending so double-clicks can't send twice
    lastTestSent.set(user.id, Date.now());

    let result;
    try {
      result = await sendTestDigest({ provider, clerkClient, hostUrl, user });
    } catch (error) {
      lastTestSent.delete(user.id);
      console.error(`Test email failed for ${user.name}:`, error);
      if (error instanceof EmailQuotaError) {
        ctx.throw(429, 'The daily email limit has been reached');
      }
      ctx.throw(502, 'The email provider rejected the message');
    }
    if (!result) {
      lastTestSent.delete(user.id);
      ctx.throw(400, 'A verified email address is required');
    }
    ctx.body = result;
  });

  // GET only asks for confirmation, because mail scanners follow links
  router.get('/api/email/unsubscribe', async (ctx: any) => {
    ctx.type = 'html';
    const { token } = ctx.query;
    if (!readUnsubscribeToken(token)) {
      ctx.status = 400;
      ctx.body = page('This unsubscribe link is not valid.');
      return;
    }
    const action = `/api/email/unsubscribe?token=${encodeURIComponent(
      token as string,
    )}`;
    ctx.body = page(
      'Stop receiving daily zug match emails?',
      `<form method="post" action="${action}"><button type="submit">Unsubscribe</button></form>`,
    );
  });

  // also the target of one-click unsubscribe from mail clients
  router.post('/api/email/unsubscribe', async (ctx: any) => {
    ctx.type = 'html';
    const userId = readUnsubscribeToken(ctx.query.token);
    if (!userId) {
      ctx.status = 400;
      ctx.body = page('This unsubscribe link is not valid.');
      return;
    }
    await EmailPreference.update(
      { digestEnabled: false },
      { where: { UserId: userId } },
    );
    ctx.body = page('You are unsubscribed from daily zug match emails.');
  });
};
