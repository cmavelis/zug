import { computed, onMounted, ref, watch } from 'vue';
import { useAuth, useClerk } from '@clerk/vue';
import { getGuestData } from '@/composables/useUser';

const isSupported =
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

// iOS only allows web push once the app is installed to the home screen
const isIos =
  typeof navigator !== 'undefined' &&
  /iphone|ipad|ipod/i.test(navigator.userAgent);
const isAndroid =
  typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
// Brave turns push off by default, so subscribing fails until the user opts in
const isBrave =
  typeof navigator !== 'undefined' &&
  'brave' in (navigator as Navigator & { brave?: unknown });
const isStandalone =
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

// shared across components
const isSubscribed = ref(false);
const permission = ref<NotificationPermission>(
  isSupported ? Notification.permission : 'denied',
);

const urlBase64ToUint8Array = (base64String: string) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

const getBrowserSubscription = async () => {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
};

// Saves the subscription under whichever user the auth header belongs to.
// The server upserts by endpoint, so this also re-points it from a previous user.
const saveSubscriptionOnServer = (
  subscription: PushSubscription,
  authHeader: string,
) =>
  fetch('/api/push/subscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authHeader}`,
    },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });

export const usePushNotifications = () => {
  const clerk = useClerk();
  const isBusy = ref(false);

  const needsInstall = computed(() => isIos && !isStandalone);

  const getAuthHeader = async () => {
    const clerkToken = await clerk.value?.session?.getToken();
    // read storage directly so a guest created elsewhere is picked up
    return clerkToken || getGuestData()?.token || null;
  };

  const refreshState = async () => {
    if (!isSupported) return;
    permission.value = Notification.permission;
    isSubscribed.value = Boolean(await getBrowserSubscription());
  };

  const subscribe = async () => {
    if (!isSupported) throw new Error('Push notifications are not supported');
    isBusy.value = true;
    try {
      const authHeader = await getAuthHeader();
      if (!authHeader) throw new Error('Sign in or play as a guest first');

      permission.value = await Notification.requestPermission();
      if (permission.value !== 'granted') {
        throw new Error('Notification permission was not granted');
      }

      const keyRes = await fetch('/api/push/public-key');
      if (!keyRes.ok) throw new Error('Push is not available on this server');
      const { publicKey } = await keyRes.json();

      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));

      const res = await saveSubscriptionOnServer(subscription, authHeader);
      if (!res.ok) {
        await subscription.unsubscribe();
        throw new Error(`Failed to save subscription (${res.status})`);
      }
      isSubscribed.value = true;
    } finally {
      isBusy.value = false;
    }
  };

  const unsubscribe = async () => {
    if (!isSupported) return;
    isBusy.value = true;
    try {
      const subscription = await getBrowserSubscription();
      if (subscription) {
        await fetch('/api/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      isSubscribed.value = false;
    } finally {
      isBusy.value = false;
    }
  };

  onMounted(refreshState);

  return {
    isSupported,
    isIos,
    isAndroid,
    isBrave,
    isStandalone,
    needsInstall,
    getAuthHeader,
    refreshState,
    permission,
    isSubscribed,
    isBusy,
    subscribe,
    unsubscribe,
  };
};

/**
 * A browser's subscription is saved under whoever turned notifications on.
 * When the signed-in user changes (guest → account, switching accounts,
 * signing out), move it to the current user, or remove it if nobody is
 * signed in, so notifications don't keep going to the previous user.
 * Call once, from App.vue.
 */
export const usePushSubscriptionSync = () => {
  const { isLoaded, userId } = useAuth();
  const { getAuthHeader, unsubscribe, refreshState } = usePushNotifications();
  let syncedIdentity: string | undefined;

  const sync = async () => {
    // before Clerk loads we can't tell a signed-out user from a loading one
    if (!isSupported || !isLoaded.value) return;
    const identity = userId.value ?? getGuestData()?.id ?? '';
    if (identity === syncedIdentity) return;
    syncedIdentity = identity;

    const subscription = await getBrowserSubscription();
    if (!subscription) return;

    const authHeader = await getAuthHeader();
    const res = authHeader
      ? await saveSubscriptionOnServer(subscription, authHeader)
      : null;
    if (!res || res.status === 401) {
      // nobody to deliver to
      await unsubscribe();
    } else if (!res.ok) {
      // transient server error: keep the subscription and retry next change
      syncedIdentity = undefined;
    }
    await refreshState();
  };

  watch(
    [isLoaded, userId],
    () => {
      sync().catch((error) => {
        syncedIdentity = undefined;
        console.error('push subscription sync failed', error);
      });
    },
    { immediate: true },
  );
};
