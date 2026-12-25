export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  // lets a provider drop a duplicate if the same send is retried
  idempotencyKey?: string;
}

// Implement this to add a provider, then register it in ./index.ts
export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<void>;
}

// The provider won't accept more mail for now, so stop the current batch
export class EmailQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailQuotaError';
  }
}
