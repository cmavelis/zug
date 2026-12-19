<script setup lang="ts">
import { computed } from 'vue';
import Button from 'primevue/button';
import ButtonStepper from '@/components/ButtonStepper.vue';
import type { MatchHistory } from '@/composables/useMatchHistory';
import type { ReactiveGameState } from '@/views/MatchView.vue';

const props = defineProps<{
  history: MatchHistory;
  // the live game, not the frame being shown
  gameState: ReactiveGameState;
  // whose "seen the latest turn" flag drives the replay highlight; null for
  // spectators, who get no highlight
  playerID: number | null;
}>();

// the history object's refs aren't unwrapped in the template
const turn = computed(() => props.history.historyTurn.value);
const step = computed(() => props.history.historyTurnStep.value);
const isActiveTurn = computed(() => props.history.isActiveTurn.value);

const hasHistory = computed(() => (props.gameState.G.history?.length ?? 0) > 0);
const label = computed(() => {
  if (!isActiveTurn.value) {
    return `Turn ${turn.value}, step ${step.value}/${props.history.turnStepCount.value}`;
  }
  return props.gameState.ctx.gameover ? 'End of game' : 'Current turn';
});
const atStart = computed(
  () => !hasHistory.value || (turn.value <= 1 && step.value <= 1),
);
const lastTurnSeen = computed(() => {
  if (props.history.finalTurnWatched.value || props.playerID === null) {
    return true;
  }
  return props.gameState.G.players?.[props.playerID]?.seenLatestTurn ?? true;
});
</script>

<template>
  <div class="history-controls">
    <span class="history-label">{{ label }}</span>
    <div class="history-buttons">
      <ButtonStepper
        icon="pi pi-caret-left"
        aria-label="Back one step"
        :disabled="atStart"
        @click="history.decrementHistoryStep()"
      />
      <Button
        label="Replay last turn"
        icon="pi pi-replay"
        size="small"
        :outlined="lastTurnSeen"
        :class="{ unseen: !lastTurnSeen }"
        :disabled="!hasHistory"
        @click="history.replayLastTurn()"
      />
      <ButtonStepper
        icon="pi pi-caret-right"
        aria-label="Forward one step"
        :disabled="isActiveTurn"
        @click="history.incrementHistoryStep()"
      />
      <ButtonStepper
        icon="pi pi-fast-forward"
        aria-label="Go to current turn"
        :disabled="isActiveTurn"
        @click="history.setHistoryLastTurn()"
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
