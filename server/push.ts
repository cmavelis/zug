import { sendNotification, setVapidDetails } from 'web-push';
import { PushSubscription } from './db';

export interface PushPayload {
  title: string;
  body?: string;
  url?: string;
  // notifications with the same tag replace each other instead of stacking
  tag?: string;
}

interface SubscriptionJSON {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, HOST_URL } = process.env;
// must be an https: URL or mailto: address
const VAPID_SUBJECT =
  process.env.VAPID_SUBJECT ||
  (HOST_URL?.startsWith('https://') ? HOST_URL : 'mailto:admin@example.com');

const configureVapid = () => {
  if (!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY)) {
    console.warn(
      'Push notifications disabled: set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (generate with `npx web-push generate-vapid-keys`)',
    );
    return false;
  }
  try {
    setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    return true;
  } catch (error) {
    console.error('Push notifications disabled: invalid VAPID config', error);
    return false;
  }
};

export const pushEnabled = configureVapid();

export const getVapidPublicKey = () => (pushEnabled ? VAPID_PUBLIC_KEY : null);

export const isSubscriptionJSON = (
  value: unknown,
): value is SubscriptionJSON => {
  const v = value as SubscriptionJSON;
  return (
    typeof v?.endpoint === 'string' &&
    v.endpoint.startsWith('https://') &&
    typeof v.keys?.p256dh === 'string' &&
    typeof v.keys?.auth === 'string'
  );
};

export const saveSubscription = async (
  userId: string,
  subscription: SubscriptionJSON,
) => {
  // an endpoint belongs to one browser; re-point it if a different user signs in there
  await PushSubscription.upsert({
    endpoint: subscription.endpoint,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
    UserId: userId,
  });
};

export const removeSubscription = async (endpoint: string) => {
  await PushSubscription.destroy({ where: { endpoint } });
};

/** Send to every device the user has subscribed. Returns how many succeeded. */
export const sendPushToUser = async (
  userId: string,
  payload: PushPayload,
): Promise<number> => {
  if (!pushEnabled) return 0;

  const subscriptions = await PushSubscription.findAll({
    where: { UserId: userId },
  });
  const body = JSON.stringify(payload);

  const results = await Promise.all(
    subscriptions.map(async (sub) => {
      const { endpoint, p256dh, auth } = sub.get() as {
        endpoint: string;
        p256dh: string;
        auth: string;
      };
      try {
        await sendNotification({ endpoint, keys: { p256dh, auth } }, body, {
          TTL: 60 * 60 * 24,
          // turn alerts are time-sensitive: without this, Android holds them
          // until the phone next wakes from Doze
          urgency: 'high',
        });
        return true;
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        // subscription expired or was revoked by the user
        if (statusCode === 404 || statusCode === 410) {
          await sub.destroy();
        } else {
          console.error('push send failed', statusCode, error);
        }
        return false;
      }
    }),
  );

  return results.filter(Boolean).length;
};
