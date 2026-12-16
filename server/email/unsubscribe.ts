import jwt from 'jsonwebtoken';

const PURPOSE = 'email-unsubscribe';

// Derived so an unsubscribe link can never be used as a login or match token,
// which are signed with AUTH_SECRET directly.
const getSecret = () => {
  if (!process.env.AUTH_SECRET) throw new Error('AUTH_SECRET is not set');
  return `${process.env.AUTH_SECRET}:${PURPOSE}`;
};

export const createUnsubscribeToken = (userId: string): string =>
  jwt.sign({ purpose: PURPOSE }, getSecret(), {
    subject: userId,
    algorithm: 'HS256',
  });

/** Returns the user ID, or null if the token is invalid. */
export const readUnsubscribeToken = (token: unknown): string | null => {
  if (typeof token !== 'string') return null;
  try {
    const payload = jwt.verify(token, getSecret(), { algorithms: ['HS256'] });
    if (typeof payload === 'string' || payload.purpose !== PURPOSE) return null;
    return payload.sub ?? null;
  } catch {
    return null;
  }
};
