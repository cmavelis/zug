import { createResendProvider } from './resendProvider';
import type { EmailProvider } from './types';

type Env = Record<string, string | undefined>;

/**
 * notifications@ the domain the app is hosted on, from HOST_URL.
 * EMAIL_FROM overrides it, e.g. when HOST_URL is localhost.
 */
export const getFromAddress = (env: Env): string | null => {
  if (env.EMAIL_FROM) return env.EMAIL_FROM;
  if (!env.HOST_URL) return null;
  let hostname: string;
  try {
    hostname = new URL(env.HOST_URL).hostname;
  } catch {
    return null;
  }
  // localhost and IP addresses can't send mail
  if (!hostname.includes('.') || /^[\d.]+$/.test(hostname)) return null;
  return `zug <notifications@${hostname.replace(/^www\./, '')}>`;
};

// To add SES: write createSesProvider, then add `ses: (env) => ...` here and
// set EMAIL_PROVIDER=ses. Nothing else depends on the provider.
const providers: Record<string, (env: Env) => EmailProvider | null> = {
  resend: (env) => {
    const from = getFromAddress(env);
    return env.RESEND_API_KEY && from
      ? createResendProvider({ apiKey: env.RESEND_API_KEY, from })
      : null;
  },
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
