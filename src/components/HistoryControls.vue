<script setup lang="ts">
import { computed } from 'vue';
import Button from 'primevue/button';
import ButtonStepper from '@/components/ButtonStepper.vue';

const props = defineProps<{
  historyTurn: number;
  historyTurnStep: number;
  turnStepCount: number;
  isActiveTurn: boolean;
  gameOver: boolean;
  hasHistory: boolean;
  // highlights the replay button until the latest turn has been watched
  lastTurnSeen: boolean;
}>();
const emit = defineEmits<{
  (e: 'back'): void;
  (e: 'forward'): void;
  (e: 'replay'): void;
  (e: 'current'): void;
}>();

const label = computed(() => {
  if (!props.isActiveTurn) {
    return `Turn ${props.historyTurn}, step ${props.historyTurnStep}/${props.turnStepCount}`;
  }
  return props.gameOver ? 'End of game' : 'Current turn';
});
const atStart = computed(
  () =>
    !props.hasHistory || (props.historyTurn <= 1 && props.historyTurnStep <= 1),
);
</script>

<template>
  <div class="history-controls">
    <span class="history-label">{{ label }}</span>
    <div class="history-buttons">
      <ButtonStepper
        icon="pi pi-caret-left"
        aria-label="Back one step"
        :disabled="atStart"
        @click="emit('back')"
      />
      <Button
        label="Replay last turn"
        icon="pi pi-replay"
        size="small"
        :outlined="lastTurnSeen"
        :class="{ unseen: !lastTurnSeen }"
        :disabled="!hasHistory"
        @click="emit('replay')"
      />
      <ButtonStepper
        icon="pi pi-caret-right"
        aria-label="Forward one step"
        :disabled="isActiveTurn"
        @click="emit('forward')"
      />
      <ButtonStepper
        icon="pi pi-fast-forward"
        aria-label="Go to current turn"
        :disabled="isActiveTurn"
        @click="emit('current')"
      />
    </div>
  </div>
</template>

<style scoped>
.history-controls {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.75rem;
}

.history-buttons {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.history-label {
  opacity: 0.7;
}
</style>
