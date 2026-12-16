import { ref } from 'vue';

import { useClerkUser } from '@/composables/useClerkUser';
import { getServerURL } from '@/utils';

export interface EmailPreferences {
  // false when the server has no email provider configured
  available: boolean;
  digestEnabled: boolean;
  // the user's verified primary address, or null if they don't have one
  email: string | null;
}

export const useEmailDigest = () => {
  const { getClerkToken } = useClerkUser();
  const preferences = ref<EmailPreferences | null>(null);
  const isBusy = ref(false);

  const request = async <T = EmailPreferences>(
    path = 'preferences',
    init: RequestInit = {},
  ) => {
    const token = await getClerkToken();
    if (!token) throw new Error('Not signed in');
    const response = await fetch(`${getServerURL()}/api/email/${path}`, {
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
      preferences.value = await request();
    } catch (error) {
      console.error('Could not load email preferences', error);
    }
  };

  const setDigestEnabled = async (digestEnabled: boolean) => {
    isBusy.value = true;
    try {
      preferences.value = await request('preferences', {
        method: 'PUT',
        body: JSON.stringify({ digestEnabled }),
      });
    } finally {
      isBusy.value = false;
    }
  };

  /** Sends the digest to the user now. `sample` means no matches were waiting. */
  const sendTest = async () => {
    isBusy.value = true;
    try {
      return await request<{ to: string; sample: boolean }>('test', {
        method: 'POST',
      });
    } finally {
      isBusy.value = false;
    }
  };

  return { preferences, isBusy, load, setDigestEnabled, sendTest };
};
