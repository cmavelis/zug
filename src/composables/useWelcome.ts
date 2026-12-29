import { computed, ref, watch } from 'vue';
import { useUser as useClerkAccount } from '@clerk/vue';

import { getGuestData } from '@/composables/useUser';

// Per device, so it works without an account. Signed-in users also get a flag
// on their Clerk account, so other devices don't show the page again.
// (e2e/helpers.ts has a copy of this key)
const WELCOME_STORAGE_KEY = 'zug-welcome-dismissed';

const readSetting = () => {
  try {
    return localStorage.getItem(WELCOME_STORAGE_KEY) === 'yes';
  } catch {
    return false;
  }
};

// shared between the router guard, the welcome page and the account sync
const dismissed = ref(readSetting());

// in memory only: the lobby was opened from the welcome page during this visit
let lobbyOpened = false;

/** Lets the home page show the lobby until the page is next loaded. */
export const openLobbyForVisit = () => {
  lobbyOpened = true;
};

/** Hides the welcome page for good. Called when a match or bot game starts. */
export const dismissWelcome = () => {
  dismissed.value = true;
  try {
    localStorage.setItem(WELCOME_STORAGE_KEY, 'yes');
  } catch {
    // storage blocked: the setting lasts until the page closes
  }
};

/**
 * Whether the home page should send the visitor to the welcome page. Guests
 * have already played, so they aren't first-time visitors.
 */
export const shouldShowWelcome = () =>
  !dismissed.value && !lobbyOpened && !getGuestData();

/** Whether the signed-in user has dismissed the welcome page, on any device. */
export const useAccountWelcome = () => {
  const { user } = useClerkAccount();
  const accountDismissed = computed(
    () => user.value?.unsafeMetadata.welcomeDismissed === true,
  );
  return { user, accountDismissed };
};

/**
 * Keeps this device and the signed-in account in step: a dismissal on either
 * one reaches the other. Call once, from App.vue.
 */
export const useWelcomeSync = () => {
  const { user, accountDismissed } = useAccountWelcome();

  watch(
    [dismissed, () => user.value?.id, accountDismissed],
    async () => {
      if (!user.value) return;
      if (accountDismissed.value) {
        dismissWelcome();
      } else if (dismissed.value) {
        try {
          await user.value.update({
            // update() replaces the metadata, so keep what's there
            unsafeMetadata: {
              ...user.value.unsafeMetadata,
              welcomeDismissed: true,
            },
          });
        } catch (error) {
          // still dismissed on this device; retried on the next visit
          console.error('Could not save welcome dismissal', error);
        }
      }
    },
    { immediate: true },
  );
};
