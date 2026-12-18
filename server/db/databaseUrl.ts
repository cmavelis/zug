import 'dotenv/config';

export const DATABASE_URL: string =
  process.env.DATABASE_PRIVATE_URL || process.env.DATABASE_URL;
