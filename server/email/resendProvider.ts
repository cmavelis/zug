import {
  EmailQuotaError,
  type EmailMessage,
  type EmailProvider,
} from './types';

const RESEND_EMAILS_URL = 'https://api.resend.com/emails';
const QUOTA_ERRORS = ['daily_quota_exceeded', 'monthly_quota_exceeded'];

interface ResendConfig {
  apiKey: string;
  from: string;
  fetchImpl?: typeof fetch;
}

export const createResendProvider = ({
  apiKey,
  from,
  fetchImpl = fetch,
}: ResendConfig): EmailProvider => ({
  name: 'resend',
  async send({
    to,
    subject,
    html,
    text,
    headers,
    idempotencyKey,
  }: EmailMessage) {
    const response = await fetchImpl(RESEND_EMAILS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify({ from, to, subject, html, text, headers }),
    });

    if (response.ok) return;

    const error = (await response.json().catch(() => null)) as {
      name?: string;
      message?: string;
    } | null;
    const detail = `Resend ${response.status} ${
      error?.name ?? 'unknown_error'
    }: ${error?.message ?? 'no message'}`;
    if (error?.name && QUOTA_ERRORS.includes(error.name)) {
      throw new EmailQuotaError(detail);
    }
    throw new Error(detail);
  },
});
