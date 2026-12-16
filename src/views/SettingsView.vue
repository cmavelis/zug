<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { SignInButton, useAuth } from '@clerk/vue';
import { useEmailDigest } from '@/composables/useEmailDigest';
import { usePushNotifications } from '@/composables/usePushNotifications';
import { useToast } from '@/composables/useToast';
import { useUser } from '@/composables/useUser';
import { safeReturnPath, signUpRedirectUrl } from '@/utils/signUp';

// Sections are gated by user type: 'anonymous' has nothing to configure yet,
// guests and Clerk users can both get notifications. Put account-only
// settings behind userType === 'clerk'.
const { userType } = useUser();
// before Clerk loads, a signed-in user looks like a guest or anonymous
const { isLoaded } = useAuth();

// Clerk sends new accounts here with ?welcome=1&next=<where they signed up>
const route = useRoute();
const isWelcome = computed(
  () => route.query.welcome !== undefined && userType.value === 'clerk',
);
const continueTo = computed(() => safeReturnPath(route.query.next) ?? '/');

const {
  isSupported,
  isIos,
  isAndroid,
  isBrave,
  isStandalone,
  needsInstall,
  refreshState,
  permission,
  isSubscribed,
  isBusy,
  subscribe,
  unsubscribe,
} = usePushNotifications();
const toast = useToast(5000);

const unblockSteps = isIos
  ? 'open Settings → Notifications → zug'
  : isAndroid && isStandalone
  ? 'long-press the zug icon → App info → Notifications'
  : isAndroid
  ? 'tap the icon left of the address bar → Permissions → Notifications'
  : 'click the icon left of the address bar and allow notifications for this site';

// in-app browsers (Instagram, Facebook, etc.) don't support push
const unsupportedMessage = `This browser doesn't support notifications. If you opened this link inside another app, open it in ${
  isAndroid ? 'Chrome' : 'your regular browser'
} instead.`;

const status = computed(() => {
  if (needsInstall.value)
    return 'On iOS, notifications only work from the installed app. Tap Share → Add to Home Screen, then open zug from there.';
  if (!isSupported) return unsupportedMessage;
  if (permission.value === 'denied')
    return `Notifications are blocked. To allow them, ${unblockSteps}, then come back here.`;
  return isSubscribed.value
    ? 'On for this device.'
    : "Get notified on this device when it's your turn.";
});

const canToggle = computed(
  () => isSupported && !needsInstall.value && permission.value !== 'denied',
);

const braveTip =
  'Brave turns push notifications off by default. Turn on "Use Google services for push messaging" in Brave\'s privacy settings, or use another browser.';

// pick up permission changes made in system or browser settings
const onVisible = () => {
  if (document.visibilityState === 'visible') refreshState();
};
onMounted(() => document.addEventListener('visibilitychange', onVisible));
onUnmounted(() => document.removeEventListener('visibilitychange', onVisible));

const toggle = async () => {
  try {
    if (isSubscribed.value) {
      await unsubscribe();
      toast.add({ severity: 'info', summary: 'Notifications turned off' });
    } else {
      await subscribe();
      toast.add({
        severity: 'success',
        summary: 'Notifications on',
        detail: "We'll let you know when it's your turn.",
      });
    }
  } catch (error) {
    // pushManager.subscribe rejects with AbortError when Brave's push is off
    const braveBlocked = isBrave && (error as Error).name === 'AbortError';
    toast.add({
      severity: 'error',
      summary: 'Could not change notifications',
      detail: braveBlocked ? braveTip : (error as Error).message,
    });
  }
};

// email needs a verified address, which only Clerk accounts have
const {
  preferences: email,
  isBusy: isEmailBusy,
  load: loadEmail,
  setDigestEnabled,
  sendTest: sendTestEmail,
} = useEmailDigest();
watch(
  userType,
  (type) => {
    if (type === 'clerk') loadEmail();
  },
  { immediate: true },
);

const emailStatus = computed(() => {
  if (!email.value?.email)
    return 'Add a verified email address to your account to get a daily email when matches are waiting on your move.';
  return email.value.digestEnabled
    ? `On. One email a day goes to ${email.value.email} when matches are waiting on your move.`
    : `Get one email a day at ${email.value.email} when matches are waiting on your move.`;
});

const sendTest = async () => {
  try {
    const { to, sample } = await sendTestEmail();
    toast.add({
      severity: 'success',
      summary: `Test email sent to ${to}`,
      detail: sample
        ? 'No matches are waiting on you, so it lists sample matches.'
        : undefined,
    });
  } catch (error) {
    toast.add({
      severity: 'error',
      summary: 'Could not send test email',
      detail: (error as Error).message,
    });
  }
};

const toggleEmail = async () => {
  const enable = !email.value?.digestEnabled;
  try {
    await setDigestEnabled(enable);
    toast.add(
      enable
        ? { severity: 'success', summary: 'Daily email on' }
        : { severity: 'info', summary: 'Daily email turned off' },
    );
  } catch (error) {
    toast.add({
      severity: 'error',
      summary: 'Could not change daily email',
      detail: (error as Error).message,
    });
  }
};
</script>

<template>
  <main class="settings">
    <h1>Settings</h1>
    <p v-if="isLoaded && isWelcome" class="welcome">
      Welcome to zug! Choose how you'd like to hear when it's your move. You can
      change this later from your account menu.
    </p>

    <template v-if="!isLoaded" />

    <section v-else-if="userType === 'anonymous'">
      <p class="status">
        Sign in, or start a game as a guest, to change your settings.
      </p>
      <SignInButton :sign-up-force-redirect-url="signUpRedirectUrl()" />
    </section>

    <section v-else>
      <h2>App notifications</h2>
      <p class="status">{{ status }}</p>
      <button v-if="canToggle" :disabled="isBusy" @click="toggle">
        <i class="pi pi-bell" />
        {{ isSubscribed ? 'Turn off' : 'Turn on' }}
      </button>
      <p v-if="canToggle && isBrave && !isSubscribed" class="tip">
        {{ braveTip }}
      </p>
      <p v-if="canToggle && isAndroid && !isStandalone" class="tip">
        Tip: install zug from Chrome's ⋮ menu → Add to Home screen, so
        notifications come from zug rather than Chrome.
      </p>
      <div class="help">
        <p>Not getting notifications?</p>
        <ul>
          <li v-if="isAndroid">
            Check that notifications are on for
            {{ isStandalone ? 'zug' : 'Chrome' }} in Android Settings → Apps,
            and that battery saver isn't restricting it.
          </li>
          <li>
            <RouterLink to="/push-test">Run the notification test</RouterLink>
          </li>
        </ul>
      </div>
    </section>

    <section v-if="isLoaded && userType === 'clerk' && email?.available">
      <h2>Daily email</h2>
      <p class="status">{{ emailStatus }}</p>
      <button v-if="email.email" :disabled="isEmailBusy" @click="toggleEmail">
        <i class="pi pi-envelope" />
        {{ email.digestEnabled ? 'Turn off' : 'Turn on' }}
      </button>
      <div v-if="email.email" class="help">
        <button class="link-button" :disabled="isEmailBusy" @click="sendTest">
          Send me a test email now
        </button>
      </div>
    </section>

    <RouterLink v-if="isLoaded && isWelcome" :to="continueTo" class="continue">
      Continue <i class="pi pi-arrow-right" />
    </RouterLink>
  </main>
</template>

<style scoped>
.settings {
  max-width: 32rem;
  margin: 0 auto;
  padding: 0 16px;
}

section {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid var(--color-border);
}

h2 {
  font-size: 1.2rem;
  margin-bottom: 0.5rem;
}

button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  font-size: 15px;
  margin: 0.5rem 0 1rem;
}

.status {
  margin-bottom: 0.75rem;
}

.help .link-button {
  margin: 0;
  padding: 0;
  font-size: 14px;
  background: none;
  border: none;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.welcome {
  margin-bottom: 0.5rem;
}

.continue {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 1.5rem;
  font-size: 15px;
}

.tip {
  font-size: 14px;
  margin-bottom: 1rem;
}

.help {
  font-size: 14px;
  opacity: 0.8;
}

.help ul {
  list-style: none;
  margin: 0.25rem 0 0;
  padding: 0;
}

.help li + li {
  margin-top: 0.5rem;
}
</style>
