// New accounts land on Settings to choose how they hear about their turn,
// then continue to the page they signed up from.
const WELCOME_PAGE = '/settings';

/** Where Clerk sends someone after sign-up (not after sign-in). */
export const signUpRedirectUrl = (returnTo?: string) => {
  const query = new URLSearchParams({ welcome: '1' });
  const next = safeReturnPath(returnTo);
  if (next && !next.startsWith(WELCOME_PAGE)) query.set('next', next);
  return `${WELCOME_PAGE}?${query}`;
};

/** Only same-site paths, so `next` can't send people to another site. */
export const safeReturnPath = (value: unknown): string | null =>
  typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : null;
