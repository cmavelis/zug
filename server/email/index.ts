import { createResendProvider } from './resendProvider';
import type { EmailProvider } from './types';

type Env = Record<string, string | undefined>;

// To add SES: write createSesProvider, then add `ses: (env) => ...` here and
// set EMAIL_PROVIDER=ses. Nothing else depends on the provider.
const providers: Record<string, (env: Env) => EmailProvider | null> = {
  resend: (env) =>
    env.RESEND_API_KEY && env.EMAIL_FROM
      ? createResendProvider({
          apiKey: env.RESEND_API_KEY,
          from: env.EMAIL_FROM,
        })
      : null,
};

/** Returns the configured provider, or null when email is not set up. */
export const getEmailProvider = (
  env: Env = process.env,
): EmailProvider | null => {
  const providerName = env.EMAIL_PROVIDER || 'resend';
  const createProvider = providers[providerName];
  if (!createProvider) {
    console.error(`Email disabled: unknown EMAIL_PROVIDER "${providerName}"`);
    return null;
  }
  return createProvider(env);
};

export type { EmailMessage, EmailProvider } from './types';
export { EmailQuotaError } from './types';
