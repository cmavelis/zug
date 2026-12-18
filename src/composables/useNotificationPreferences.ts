import { ref } from 'vue';

import { getServerURL } from '@/utils';

export type Channel = 'app' | 'discord' | 'email' | 'off';
export type Slot = 'turn' | 'digest';

export interface NotificationPreferences {
  // false for guests, who can't link Discord or verify an email
  account: boolean;
  turn: Exclude<Channel, 'email'>;
  digest: Channel;
  channels: {
    // devices: how many browsers have app notifications on, across all devices
    app: { available: boolean; devices: number };
    discord: {
      available: boolean;
      linked: boolean;
      // the bot can only message people who share a server with it
      inServer: boolean;
      inviteUrl: string | null;
    };
    email: { available: boolean; address: string | null };
  };
}

/** Works for Clerk users and guests alike; pass the push composable's getAuthHeader. */
export const useNotificationPreferences = (
  getAuthHeader: () => Promise<string | null>,
) => {
  const preferences = ref<NotificationPreferences | null>(null);
  const loadFailed = ref(false);
  const isBusy = ref(false);

  const request = async <T = NotificationPreferences>(
    path: string,
    init: RequestInit = {},
  ) => {
    const token = await getAuthHeader();
    if (!token) throw new Error('Not signed in');
    const response = await fetch(`${getServerURL()}/api/${path}`, {
      ...init,
      headers: { authorization: token, 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      // the server's 4xx messages are written for people
      const message = response.status < 500 && (await response.text());
      throw new Error(message || `Request failed (${response.status})`);
    }
    return (await response.json()) as T;
  };

  const load = async () => {
    try {
      preferences.value = await request('notifications/preferences');
      loadFailed.value = false;
    } catch (error) {
      loadFailed.value = true;
      console.error('Could not load notification preferences', error);
    }
  };

  const choose = async (slot: Slot, channel: Channel) => {
    isBusy.value = true;
    try {
      preferences.value = await request('notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify({ [slot]: channel }),
      });
    } finally {
      isBusy.value = false;
    }
  };

  /** Sends the digest email now. `sample` means no matches were waiting. */
  const sendTestEmail = async () => {
    isBusy.value = true;
    try {
      return await request<{ to: string; sample: boolean }>('email/test', {
        method: 'POST',
      });
    } finally {
      isBusy.value = false;
    }
  };

  return { preferences, loadFailed, isBusy, load, choose, sendTestEmail };
};
