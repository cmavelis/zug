<script setup lang="ts">
import { computed } from 'vue';
import Button from 'primevue/button';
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
const isPlaying = computed(() => props.history.isPlaying.value);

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
// icon above a short label (PrimeVue's vertical button)
const buttonProps = {
  size: 'small',
  outlined: true,
  iconPos: 'top',
  class: 'history-button',
} as const;

const lastTurnSeen = computed(() => {
  if (props.history.latestTurnWatched.value || props.playerID === null) {
    return true;
  }
  return props.gameState.G.players?.[props.playerID]?.seenLatestTurn ?? true;
});
// on the live turn the board has its own halos, so this one stays out of the
// way there (the replay button is still filled in until the turn is watched)
const showHalo = computed(
  () =>
    !lastTurnSeen.value &&
    (!isActiveTurn.value || Boolean(props.gameState.ctx.gameover)),
);
</script>

<template>
  <div class="history-controls">
    <span class="history-label">{{ label }}</span>
    <span class="p-buttonset history-buttons" :class="{ 'halo-box': showHalo }">
      <Button
        label="Prev turn"
        icon="pi pi-step-backward"
        v-bind="buttonProps"
        :disabled="atStart"
        @click="history.decrementHistoryTurn()"
      />
      <Button
        label="Step"
        aria-label="Step back"
        icon="pi pi-caret-left"
        v-bind="buttonProps"
        :disabled="atStart"
        @click="history.decrementHistoryStep()"
      />
      <Button
        v-if="isPlaying"
        label="Stop"
        icon="pi pi-stop"
        v-bind="buttonProps"
        @click="history.stopPlayback()"
      />
      <Button
        v-else
        label="Replay"
        icon="pi pi-replay"
        v-bind="buttonProps"
        :outlined="lastTurnSeen"
        :class="{ unseen: !lastTurnSeen }"
        :disabled="!hasHistory"
        @click="history.replayLastTurn()"
      />
      <Button
        label="Step"
        aria-label="Step forward"
        icon="pi pi-caret-right"
        v-bind="buttonProps"
        :disabled="isActiveTurn"
        @click="history.incrementHistoryStep()"
      />
      <Button
        label="Current"
        icon="pi pi-fast-forward"
        v-bind="buttonProps"
        :disabled="isActiveTurn"
        @click="history.setHistoryLastTurn()"
      />
    </span>
  </div>
</template>

<style scoped>
.history-controls {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;

  touch-action: manipulation;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

.history-buttons {
  display: flex;
  position: relative;
  border-radius: var(--border-radius);
}

/*
 * p-buttonset drops each button's right border and lets the next button's
 * left border be the divider, which fades with that button when it's
 * disabled. Keep every border and overlap neighbours by 1px instead, with
 * enabled buttons on top, so each divider is drawn by an enabled button.
 */
.history-buttons.p-buttonset .history-button.p-button:not(:last-child) {
  border-right: 1px solid;
}

.history-buttons.p-buttonset .history-button.p-button:not(:first-child) {
  margin-left: -1px;
}

.history-buttons.p-buttonset .history-button.p-button:not(:disabled) {
  z-index: 1;
}

/* the theme's small buttons are too wide for five across a phone */
.history-button {
  min-width: 4.25rem;
  padding: 0.4rem 0.5rem;
  font-size: 0.8rem;
  white-space: nowrap;
}

.history-label {
  opacity: 0.7;
}
</style>
