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

const tooltip = computed(() => {
  if (needsInstall.value)
    return 'To get notifications on iOS, tap Share → Add to Home Screen, then open zug from there';
  if (permission.value === 'denied')
    return 'Notifications are blocked in your browser settings';
  return isSubscribed.value
    ? 'Notifications on — click to turn off'
    : 'Get notified when it is your turn';
});

const onClick = async () => {
  if (needsInstall.value || permission.value === 'denied') {
    toast.add({
      severity: 'info',
      summary: 'Notifications',
      detail: tooltip.value,
    });
    return;
  }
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
      summary: 'Could not enable notifications',
      detail: (error as Error).message,
    });
  }
};
</script>

<template>
  <button
    v-if="isSupported || needsInstall"
    v-tooltip.bottom="tooltip"
    class="notification-toggle"
    :class="{ on: isSubscribed }"
    :disabled="isBusy"
    :aria-pressed="isSubscribed"
    aria-label="Turn notifications on or off"
    @click="onClick"
  >
    <i class="pi pi-bell" />
  </button>
</template>

<style scoped>
.notification-toggle {
  background: none;
  border: none;
  cursor: pointer;
  color: var(--color-text);
  opacity: 0.5;
  font-size: 1rem;
  transition:
    opacity 0.3s,
    color 0.3s;
}

.notification-toggle.on {
  color: var(--color-theme-primary);
  opacity: 1;
}

.notification-toggle:hover:not(:disabled) {
  opacity: 1;
}

.notification-toggle:disabled {
  cursor: wait;
}
</style>
