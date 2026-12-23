<script setup lang="ts">
import SelectButton from 'primevue/selectbutton';
import {
  REPLAY_SPEED_OPTIONS,
  useReplaySpeed,
} from '@/composables/useReplaySpeed';

// the same per-device setting as on the Settings page
const { replaySpeed } = useReplaySpeed();
</script>

<template>
  <div class="replay-speed">
    <span id="replay-speed-label" class="muted">Replay speed</span>
    <SelectButton
      v-model="replaySpeed"
      :options="REPLAY_SPEED_OPTIONS"
      option-label="label"
      option-value="value"
      :allow-empty="false"
      aria-labelledby="replay-speed-label"
    />
  </div>
</template>

<style scoped>
.replay-speed {
  display: flex;
  gap: 0.75rem;
  justify-content: center;
  align-items: center;
  margin: 0.75rem 0;
  font-size: 0.8rem;
  /* like the history buttons: rapid taps shouldn't zoom or select text */
  touch-action: manipulation;
  -webkit-user-select: none;
  user-select: none;
}

.replay-speed :deep(.p-button) {
  padding: 0.4rem 0.6rem;
  font-size: 0.8rem;
}

.muted {
  opacity: 0.7;
}
</style>
