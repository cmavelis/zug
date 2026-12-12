<script setup lang="ts">
import { computed } from 'vue';
import { usePushNotifications } from '@/composables/usePushNotifications';
import { useToast } from '@/composables/useToast';

const {
  isSupported,
  needsInstall,
  permission,
  isSubscribed,
  isBusy,
  subscribe,
  unsubscribe,
} = usePushNotifications();
const toast = useToast(5000);

const status = computed(() => {
  if (needsInstall.value)
    return 'On iOS, notifications only work from the installed app. Tap Share → Add to Home Screen, then open zug from there.';
  if (!isSupported) return "This browser doesn't support notifications.";
  if (permission.value === 'denied')
    return 'Notifications are blocked in your browser settings.';
  return isSubscribed.value
    ? 'On for this device.'
    : "Get notified on this device when it's your turn.";
});

const canToggle = computed(
  () => isSupported && !needsInstall.value && permission.value !== 'denied',
);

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
    toast.add({
      severity: 'error',
      summary: 'Could not change notifications',
      detail: (error as Error).message,
    });
  }
};
</script>

<template>
  <main class="settings">
    <h1>Settings</h1>

    <section>
      <h2>Notifications</h2>
      <p class="status">{{ status }}</p>
      <button v-if="canToggle" :disabled="isBusy" @click="toggle">
        <i class="pi pi-bell" />
        {{ isSubscribed ? 'Turn off' : 'Turn on' }}
      </button>
      <p class="help">
        Not getting notifications?
        <RouterLink to="/push-test">Run the notification test</RouterLink>
      </p>
    </section>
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

.help {
  font-size: 14px;
  opacity: 0.8;
}
</style>
