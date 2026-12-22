<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, watch } from 'vue';
import { useRoute } from 'vue-router';
import { SignInButton, useAuth, useClerk } from '@clerk/vue';
import {
  useNotificationPreferences,
  type Channel,
  type Slot,
} from '@/composables/useNotificationPreferences';
import { usePushNotifications } from '@/composables/usePushNotifications';
import { useToast } from '@/composables/useToast';
import { useTurnSound } from '@/composables/useTurnSound';
import { useReplaySpeed, type ReplaySpeed } from '@/composables/useReplaySpeed';
import { getNotificationSound } from '@/utils/notificationSound';
import { useUser } from '@/composables/useUser';
import { safeReturnPath, signUpRedirectUrl } from '@/utils/signUp';

// Sections are gated by user type: 'anonymous' has nothing to configure yet,
// guests and Clerk users can both get notifications. Put account-only
// settings behind userType === 'clerk'.
const { userType, userName } = useUser();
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
  getAuthHeader,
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
    : 'Off for this device. Choosing App above turns it on.';
});

const canToggle = computed(
  () => isSupported && !needsInstall.value && permission.value !== 'denied',
);

const braveTip =
  'Brave turns push notifications off by default. Turn on "Use Google services for push messaging" in Brave\'s privacy settings, or use another browser.';

// pick up permission changes made in system or browser settings
// and accounts linked in another tab
const onVisible = () => {
  if (document.visibilityState !== 'visible') return;
  refreshState();
  if (prefs.value) loadPrefs();
};
onMounted(() => document.addEventListener('visibilitychange', onVisible));
onUnmounted(() => document.removeEventListener('visibilitychange', onVisible));

const toggle = async () => {
  try {
    if (isSubscribed.value) {
      await unsubscribe();
      toast.add({
        severity: 'info',
        summary: 'App notifications off for this device',
      });
    } else {
      await subscribe();
      toast.add({
        severity: 'success',
        summary: 'App notifications on for this device',
      });
    }
    await loadPrefs();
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

// One channel per kind of notification. Each column says below the table
// what it needs, so a disabled cell always has an explanation.
const {
  preferences: prefs,
  loadFailed,
  isBusy: isPrefsBusy,
  load: loadPrefs,
  choose: choosePreference,
  sendTestEmail,
} = useNotificationPreferences(getAuthHeader);
watch(
  [isLoaded, userType],
  ([loaded, type]) => {
    if (loaded && type !== 'anonymous') loadPrefs();
  },
  { immediate: true },
);

const CHANNEL_LABELS: Record<Channel, string> = {
  app: 'App',
  discord: 'Discord',
  email: 'Email',
  off: 'Off',
};

const rows: { slot: Slot; label: string; hint: string; channels: Channel[] }[] =
  [
    {
      slot: 'turn',
      label: 'Every turn',
      hint: "When it's your move or a match ends",
      channels: ['app', 'discord'],
    },
    {
      slot: 'digest',
      label: 'Daily digest',
      hint: 'Once a day, if matches are waiting on you',
      channels: ['app', 'discord', 'email'],
    },
  ];

// channels the server hasn't set up get no column
const columns = computed(() =>
  (['app', 'discord', 'email'] as const).filter(
    (c) => prefs.value?.channels[c].available,
  ),
);

const isReady = (channel: Channel) => {
  const channels = prefs.value?.channels;
  if (!channels) return false;
  switch (channel) {
    case 'app':
      return canToggle.value || channels.app.devices > 0;
    case 'discord':
      return channels.discord.linked && channels.discord.inServer;
    case 'email':
      return Boolean(channels.email.address);
    default:
      return true;
  }
};

// v-model resets the radios after a failed save, which :checked can't do
const selection = reactive<Record<Slot, Channel | null>>({
  turn: null,
  digest: null,
});
watch(
  prefs,
  (value) => {
    selection.turn = value?.turn ?? null;
    selection.digest = value?.digest ?? null;
  },
  { immediate: true },
);

const pick = async (slot: Slot, channel: Channel) => {
  const label = rows.find((r) => r.slot === slot)!.label;
  try {
    // choosing App on a device without notifications turns them on here
    if (channel === 'app' && !isSubscribed.value && canToggle.value) {
      await subscribe();
    }
    await choosePreference(slot, channel);
    toast.add(
      channel === 'off'
        ? { severity: 'info', summary: `${label}: off` }
        : {
            severity: 'success',
            summary: `${label}: ${CHANNEL_LABELS[channel]}`,
          },
    );
  } catch (error) {
    selection[slot] = prefs.value?.[slot] ?? null;
    const braveBlocked = isBrave && (error as Error).name === 'AbortError';
    toast.add({
      severity: 'error',
      summary: `Could not change ${label.toLowerCase()}`,
      detail: braveBlocked ? braveTip : (error as Error).message,
    });
  }
};

const appUnreachable = computed(
  () =>
    prefs.value?.channels.app.devices === 0 &&
    (prefs.value.turn === 'app' || prefs.value.digest === 'app'),
);

const otherDevices = computed(() => {
  const devices = prefs.value?.channels.app.devices ?? 0;
  return Math.max(0, devices - (isSubscribed.value ? 1 : 0));
});

const discordStatus = computed(() => {
  const discord = prefs.value?.channels.discord;
  if (!prefs.value?.account) {
    return 'Create an account and connect Discord to get messages from the zug bot.';
  }
  if (!discord?.linked) {
    return 'Connect your Discord account so the zug bot can message you.';
  }
  if (!discord.inServer) {
    return 'Join the zug Discord server: the bot can only message people who share a server with it.';
  }
  return 'Messages come from the zug bot.';
});

const emailStatus = computed(() => {
  const address = prefs.value?.channels.email.address;
  if (!prefs.value?.account) return 'Create an account to get the daily email.';
  if (!address)
    return 'Add a verified email address to your account to get the daily digest by email.';
  return `Goes to ${address}. Email is only for the daily digest.`;
});

const clerk = useClerk();
const connectDiscord = () => clerk.value?.openUserProfile();

// Not a channel: it can be on alongside any of them, and it's per device
const { soundEnabled } = useTurnSound();
const toggleSound = async () => {
  soundEnabled.value = !soundEnabled.value;
  if (!soundEnabled.value) return;
  // a preview, which also lets the browser play it later
  const audio = new Audio(await getNotificationSound(userName.value));
  audio.volume = 0.75;
  audio.play().catch(() => {});
};

// per device, like the sound
const { replaySpeed } = useReplaySpeed();
const replaySpeedOptions: { value: ReplaySpeed; label: string }[] = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
];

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

    <template v-else>
      <section>
        <h2>Notifications</h2>
        <p v-if="loadFailed" class="status">
          Could not load your notification settings.
          <button class="link-button" @click="loadPrefs">Try again</button>
        </p>
        <template v-else-if="prefs">
          <p class="status">Choose where each kind of notification goes.</p>
          <table class="channels">
            <thead>
              <tr>
                <td />
                <th v-for="channel in columns" :key="channel" scope="col">
                  {{ CHANNEL_LABELS[channel] }}
                </th>
                <th scope="col">Off</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.slot">
                <th scope="row">
                  {{ row.label }}
                  <small>{{ row.hint }}</small>
                </th>
                <td
                  v-for="channel in [...columns, 'off' as const]"
                  :key="channel"
                >
                  <input
                    v-if="row.channels.includes(channel) || channel === 'off'"
                    v-model="selection[row.slot]"
                    type="radio"
                    :name="row.slot"
                    :value="channel"
                    :disabled="isPrefsBusy || isBusy || !isReady(channel)"
                    :aria-label="`${row.label}: ${CHANNEL_LABELS[channel]}`"
                    @change="pick(row.slot, channel)"
                  />
                  <span
                    v-else
                    class="not-offered"
                    :title="`${CHANNEL_LABELS[channel]} is only for the daily digest`"
                    >—</span
                  >
                </td>
              </tr>
            </tbody>
          </table>
        </template>
      </section>

      <section
        v-if="prefs?.channels.app.available"
        class="channel"
        data-channel="app"
      >
        <h3>App</h3>
        <p class="status">{{ status }}</p>
        <p v-if="otherDevices" class="status">
          Also on {{ otherDevices }} other
          {{ otherDevices === 1 ? 'device' : 'devices' }}.
        </p>
        <p v-if="appUnreachable" class="warning">
          No device has app notifications on, so nothing will arrive. Turn them
          on for this device or choose another channel.
        </p>
        <button v-if="canToggle" :disabled="isBusy" @click="toggle">
          <i class="pi pi-bell" />
          {{
            isSubscribed
              ? 'Turn off for this device'
              : 'Turn on for this device'
          }}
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

      <section
        v-if="prefs?.channels.discord.available"
        class="channel"
        data-channel="discord"
      >
        <h3>Discord</h3>
        <p class="status">{{ discordStatus }}</p>
        <template v-if="prefs.account">
          <button v-if="!prefs.channels.discord.linked" @click="connectDiscord">
            <i class="pi pi-discord" /> Connect Discord
          </button>
          <template v-else-if="!prefs.channels.discord.inServer">
            <a
              v-if="prefs.channels.discord.inviteUrl"
              class="button-link"
              :href="prefs.channels.discord.inviteUrl"
              target="_blank"
              rel="noopener"
            >
              <i class="pi pi-discord" /> Join the server
            </a>
          </template>
          <div v-if="!isReady('discord')" class="help">
            <button
              class="link-button"
              :disabled="isPrefsBusy"
              @click="loadPrefs"
            >
              Done? Check again
            </button>
          </div>
        </template>
      </section>

      <section
        v-if="prefs?.channels.email.available"
        class="channel"
        data-channel="email"
      >
        <h3>Email</h3>
        <p class="status">{{ emailStatus }}</p>
        <div v-if="prefs.channels.email.address" class="help">
          <button class="link-button" :disabled="isPrefsBusy" @click="sendTest">
            Send me a test email now
          </button>
        </div>
      </section>
    </template>

    <section v-if="isLoaded" class="sound">
      <h2>Sound</h2>
      <label class="toggle">
        <input type="checkbox" :checked="soundEnabled" @change="toggleSound" />
        Play a sound when it's your turn
      </label>
      <p class="tip">
        For a match open in a background tab or window. This works alongside
        your notifications, and only on this device.
      </p>
    </section>

    <section v-if="isLoaded" class="replay-speed">
      <h2>Replay speed</h2>
      <div class="speed-options" role="radiogroup" aria-label="Replay speed">
        <label
          v-for="option in replaySpeedOptions"
          :key="option.value"
          class="toggle"
        >
          <input
            v-model="replaySpeed"
            type="radio"
            name="replay-speed"
            :value="option.value"
          />
          {{ option.label }}
        </label>
      </div>
      <p class="tip">
        How fast a turn plays back when you replay it. Only on this device.
      </p>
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

h3 {
  font-size: 1.05rem;
  margin-bottom: 0.5rem;
}

.channels {
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 0.5rem;
}

.channels th,
.channels td {
  padding: 10px 6px;
  text-align: center;
  border-bottom: 1px solid var(--color-border);
}

.channels thead th {
  font-weight: 600;
  font-size: 14px;
}

.channels tbody th {
  text-align: left;
  font-weight: 600;
}

.channels small {
  display: block;
  font-weight: normal;
  font-size: 13px;
  opacity: 0.75;
}

.channels input {
  width: 20px;
  height: 20px;
  margin: 0;
  cursor: pointer;
}

.channels input:disabled {
  cursor: not-allowed;
  opacity: 0.3;
}

.not-offered {
  opacity: 0.5;
}

.channel {
  margin-top: 1rem;
}

.warning {
  font-size: 14px;
  color: var(--p-red-500, #c0392b);
  margin-bottom: 0.75rem;
}

.button-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  font-size: 15px;
  margin: 0.5rem 0 1rem;
  border: 1px solid currentColor;
  border-radius: 4px;
  text-decoration: none;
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

.link-button {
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

.toggle {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 15px;
  margin-bottom: 0.5rem;
  cursor: pointer;
}

.speed-options {
  display: flex;
  flex-wrap: wrap;
  gap: 0 1.5rem;
}

.toggle input {
  width: 20px;
  height: 20px;
  margin: 0;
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
