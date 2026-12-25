<script setup lang="ts">
// Diagnostics page for testing push on devices without dev tools (e.g. iOS)
import { computed, onMounted, ref } from 'vue';
import { usePushNotifications } from '@/composables/usePushNotifications';
import { useUser } from '@/composables/useUser';

const {
  isSupported,
  isIos,
  isAndroid,
  isBrave,
  isStandalone,
  needsInstall,
  permission,
  isSubscribed,
  isBusy,
  getAuthHeader,
  refreshState,
  subscribe,
  unsubscribe,
} = usePushNotifications();
const { userName, createNewGuest } = useUser();

const swState = ref('checking…');
const serverKey = ref('checking…');
const log = ref<string[]>([]);

const addLog = (line: string) => {
  log.value.unshift(`${new Date().toLocaleTimeString()}  ${line}`);
};

const run = async (label: string, fn: () => Promise<unknown>) => {
  try {
    addLog(`${label}…`);
    const result = await fn();
    addLog(
      `${label}: ok${
        result !== undefined ? ` (${JSON.stringify(result)})` : ''
      }`,
    );
  } catch (error) {
    addLog(`${label}: FAILED – ${(error as Error).message}`);
  }
  await refreshState();
};

const checkServiceWorker = async () => {
  if (!('serviceWorker' in navigator)) {
    swState.value = 'not supported';
    return;
  }
  const reg = await navigator.serviceWorker.getRegistration();
  swState.value = reg?.active
    ? `active (${reg.active.scriptURL})`
    : 'not registered yet';
};

const checkServerKey = async () => {
  const res = await fetch('/api/push/public-key');
  serverKey.value = res.ok ? 'configured' : `missing (${res.status})`;
};

const createGuest = () =>
  run('Create guest user', () => createNewGuest().then((g) => g.id));
const enable = () => run('Enable notifications', subscribe);
const disable = () => run('Disable notifications', unsubscribe);
const sendTest = () =>
  run('Send test push', async () => {
    const auth = await getAuthHeader();
    if (!auth) throw new Error('no user – create a guest first');
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${auth}` },
    });
    if (!res.ok) throw new Error(`server returned ${res.status}`);
    const { sent } = await res.json();
    if (!sent)
      throw new Error('server found no subscribed devices for this user');
    return `sent to ${sent} device(s)`;
  });

const rows = computed(() => [
  ['User', userName.value || 'none'],
  ['Push supported', isSupported ? 'yes' : 'no'],
  ['iOS', isIos ? 'yes' : 'no'],
  ['Android', isAndroid ? 'yes' : 'no'],
  ['Brave', isBrave ? 'yes' : 'no'],
  ['Installed (standalone)', isStandalone ? 'yes' : 'no'],
  ['Permission', permission.value],
  ['Subscribed', isSubscribed.value ? 'yes' : 'no'],
  ['Service worker', swState.value],
  ['Server VAPID key', serverKey.value],
]);

onMounted(() => {
  checkServiceWorker();
  checkServerKey().catch((e) => (serverKey.value = `error: ${e.message}`));
});
</script>

<template>
  <main class="push-test">
    <h1>Push notification test</h1>

    <p v-if="needsInstall" class="hint">
      On iOS, push only works from the installed app. Tap <b>Share</b> →
      <b>Add to Home Screen</b>, then open zug from the home screen, sign in,
      and come back here from <b>Notification settings</b> (bell icon).
    </p>

    <table>
      <tr v-for="[label, value] in rows" :key="label">
        <th>{{ label }}</th>
        <td>{{ value }}</td>
      </tr>
    </table>

    <div class="actions">
      <button v-if="!userName" :disabled="isBusy" @click="createGuest">
        1. Create guest user
      </button>
      <button :disabled="isBusy || !isSupported" @click="enable">
        2. Enable notifications
      </button>
      <button :disabled="isBusy" @click="sendTest">3. Send test push</button>
      <button :disabled="isBusy || !isSubscribed" @click="disable">
        Disable
      </button>
    </div>

    <p class="hint">
      Tip: after tapping “Send test push”, lock the phone or go to the home
      screen — iOS may not show a banner while the app is in the foreground.
    </p>

    <pre class="log">{{ log.join('\n') || 'No actions yet' }}</pre>
  </main>
</template>

<style scoped>
.push-test {
  max-width: 32rem;
  margin: 0 auto;
  padding: 0 16px;
}

table {
  width: 100%;
  border-collapse: collapse;
  margin: 1rem 0;
  font-size: 14px;
}

th,
td {
  text-align: left;
  padding: 4px 8px;
  border-bottom: 1px solid var(--color-border);
  word-break: break-all;
}

th {
  white-space: nowrap;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.actions button {
  padding: 10px 14px;
  font-size: 15px;
}

.hint {
  font-size: 14px;
  opacity: 0.8;
}

.log {
  font-size: 12px;
  white-space: pre-wrap;
  background: var(--color-background-soft);
  padding: 8px;
  min-height: 4rem;
}
</style>
