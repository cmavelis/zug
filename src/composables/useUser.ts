import { computed, ref } from 'vue';
import { useAuth } from '@clerk/vue';
import { useClerkUser } from '@/composables/useClerkUser';

export interface LocalStorageGuest {
  id: string;
  token: string;
}

export type UserType = 'clerk' | 'guest' | 'anonymous';

const guestKey = 'zug-guest-user';

export const getGuestData = (): LocalStorageGuest | null => {
  const data = localStorage.getItem(guestKey);
  if (data) {
    return JSON.parse(data);
  }
  return null;
};

// shared so every component sees a guest as soon as one is created
const guestData = ref(getGuestData());

// and when another tab creates or renames the guest
window.addEventListener('storage', (event) => {
  if (event.key === guestKey) guestData.value = getGuestData();
});

export const useUser = () => {
  const { clerkUsername } = useClerkUser();
  const { isSignedIn } = useAuth();

  const createNewGuest = async () => {
    const res = await fetch('/api/guest/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    let data: unknown;
    try {
      data = await res.json();
    } catch {
      throw new Error(`Failed to parse guest response (${res.status})`);
    }

    if (!res.ok) {
      const message = hasErrorMessage(data)
        ? data.message
        : `Failed to create guest (${res.status})`;
      throw new Error(message);
    }

    if (!isGuestResponse(data)) {
      throw new Error('Invalid guest data received from server');
    }

    const formattedData = { id: data.userID, token: data.authToken };
    guestData.value = formattedData;
    setGuestData(formattedData);
    return formattedData;
  };

  /**
   * Creates the guest first if needed. `name` is the part after "guest."; the
   * server's errors are for people.
   */
  const renameGuest = async (name: string) => {
    const guest = guestData.value ?? (await createNewGuest());
    const res = await fetch('/api/guest/name', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${guest.token}`,
      },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      const message = res.status < 500 && (await res.text());
      throw new Error(message || `Failed to change name (${res.status})`);
    }
    const { userID } = await res.json();
    const renamed = { ...guest, id: userID as string };
    guestData.value = renamed;
    setGuestData(renamed);
  };

  const userName = computed(() => clerkUsername.value || guestData.value?.id);

  const userType = computed<UserType>(() => {
    if (isSignedIn.value) return 'clerk';
    return guestData.value ? 'guest' : 'anonymous';
  });

  return {
    guestData,
    setGuestData,
    createNewGuest,
    renameGuest,
    userName,
    userType,
  };
};
const setGuestData = (payload: LocalStorageGuest) => {
  localStorage.setItem(guestKey, JSON.stringify(payload));
};

const isGuestResponse = (
  payload: unknown,
): payload is { userID: string; authToken: string } => {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('userID' in payload) ||
    !('authToken' in payload)
  ) {
    return false;
  }

  const { userID, authToken } = payload as Record<string, unknown>;
  return typeof userID === 'string' && typeof authToken === 'string';
};

const hasErrorMessage = (payload: unknown): payload is { message: string } => {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'message' in payload &&
    typeof (payload as { message: unknown }).message === 'string'
  );
};
