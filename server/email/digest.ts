import type { EmailMessage } from './types';

// stop reminding people about matches both players have walked away from
const STALE_AFTER_MS = 1000 * 60 * 60 * 24 * 14;

export interface DigestMatch {
  id: string | number;
  players: Record<string, { name?: string }>;
  state?: {
    ctx?: {
      gameover?: unknown;
      activePlayers?: Record<string, string> | null;
    };
  } | null;
  updatedAt: Date | string | number;
}

export interface WaitingMatch {
  id: string;
  opponent: string;
}

/**
 * Matches where this user still needs to submit a turn. `names` can hold more
 * than one value because seats use the Clerk username at join time, which can
 * differ from User.name if the user has since renamed.
 */
export const getWaitingMatches = (
  names: string[],
  matches: DigestMatch[],
  now: Date,
): WaitingMatch[] =>
  matches.flatMap((match) => {
    const ctx = match.state?.ctx;
    if (!ctx?.activePlayers || ctx.gameover) return [];
    if (now.getTime() - new Date(match.updatedAt).getTime() > STALE_AFTER_MS) {
      return [];
    }

    const seats = Object.entries(match.players ?? {});
    const ownSeat = seats.find(([, p]) => p.name && names.includes(p.name));
    const opponentSeat = seats.find(([id, p]) => id !== ownSeat?.[0] && p.name);
    if (!ownSeat || !opponentSeat) return [];
    if (ctx.activePlayers[ownSeat[0]] !== 'planning') return [];

    return [{ id: String(match.id), opponent: opponentSeat[1].name as string }];
  });

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const matchUrl = (hostUrl: string, id: string) =>
  `${hostUrl}/match/${encodeURIComponent(id)}`;

// iOS always opens email links in Safari, never in a home-screen web app
const APP_HINT =
  'Have zug on your home screen? Open the app there and these matches will be waiting.';

interface DigestEmailInput {
  to: string;
  matches: WaitingMatch[];
  hostUrl: string;
  unsubscribeUrl: string;
  idempotencyKey: string;
}

export const buildDigestEmail = ({
  to,
  matches,
  hostUrl,
  unsubscribeUrl,
  idempotencyKey,
}: DigestEmailInput): EmailMessage => {
  const subject =
    matches.length === 1
      ? `zug: your move against ${matches[0].opponent}`
      : `zug: ${matches.length} matches are waiting for your move`;
  const links = matches.map(({ id, opponent }) => ({
    opponent,
    url: matchUrl(hostUrl, id),
  }));

  const htmlItems = links
    .map(
      ({ opponent, url }) =>
        `<li><a href="${escapeHtml(url)}">Your move against ${escapeHtml(
          opponent,
        )}</a></li>`,
    )
    .join('');
  const html = `<p>These zug matches are waiting for you:</p><ul>${htmlItems}</ul><p>${APP_HINT}</p><p style="font-size:12px;color:#666">You get this daily email because you turned on match reminders. <a href="${escapeHtml(
    unsubscribeUrl,
  )}">Unsubscribe</a></p>`;

  const textItems = links
    .map(({ opponent, url }) => `- ${opponent}: ${url}`)
    .join('\n');
  const text = `These zug matches are waiting for you:\n\n${textItems}\n\n${APP_HINT}\n\nUnsubscribe: ${unsubscribeUrl}\n`;

  return {
    to,
    subject,
    html,
    text,
    idempotencyKey,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
};

/** The digest as a Discord message. */
export const buildDigestText = (matches: WaitingMatch[], hostUrl: string) =>
  [
    'These zug matches are waiting for your move:',
    ...matches.map(
      ({ id, opponent }) => `- ${opponent}: ${matchUrl(hostUrl, id)}`,
    ),
  ].join('\n');

/** The digest as an app notification. One match opens it; more open the home page. */
export const buildDigestPush = (matches: WaitingMatch[]) => {
  const [first] = matches;
  if (matches.length === 1) {
    return {
      title: 'Your move',
      body: `Your match against ${first.opponent} is waiting for you`,
      url: `/match/${encodeURIComponent(first.id)}`,
      tag: 'digest',
    };
  }
  const opponents = matches.map((m) => m.opponent);
  const names =
    opponents.length > 3
      ? `${opponents.slice(0, 3).join(', ')} and ${opponents.length - 3} more`
      : opponents.join(', ');
  return {
    title: `${matches.length} matches are waiting for your move`,
    body: `Against ${names}`,
    url: '/',
    tag: 'digest',
  };
};
