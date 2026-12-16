<script setup lang="ts">
import { computed, toRef } from 'vue';
import Button from 'primevue/button';
import BoardComponent from '@/components/BoardComponent.vue';
import ButtonStepper from '@/components/ButtonStepper.vue';
import { useZugClient } from '@/composables/useZugClient';
import { useMatchHistory } from '@/composables/useMatchHistory';
import { usePracticeBot } from '@/composables/usePracticeBot';
import { useBotMatchTracking } from '@/composables/useBotMatchTracking';
import { SimulChess, scoreWinner, type ZugGameObject } from '@/game/Game';
import { gameSetup } from '@/game/zugzwang/gameSetup';
import { DEFAULT_ZUG_CONFIG } from '@/game/zugzwang/config';
import type { BotLevel } from '@/game/bot';

const props = defineProps<{ level: BotLevel; pointsToWin: number }>();
const emit = defineEmits<{ (e: 'new-game'): void }>();

const practiceGame: ZugGameObject = {
  ...SimulChess,
  setup: (ctx) => gameSetup(ctx, { config: DEFAULT_ZUG_CONFIG }),
  endIf: ({ G }) => scoreWinner(G, props.pointsToWin),
};

// fresh match on every mount (local matches are cached per matchID)
const matchID = `practice-${Date.now()}`;
const human = useZugClient('0', practiceGame, matchID);
const bot = useZugClient('1', practiceGame, matchID);

const { thinking } = usePracticeBot(bot, toRef(props, 'level'));

const { gameState } = human;
const {
  boardState,
  gameLastTurn,
  isActiveTurn,
  historyTurn,
  historyTurnStep,
  incrementHistoryStep,
  decrementHistoryStep,
  replayLastTurn,
} = useMatchHistory({
  gameState,
  matchClientOne: human,
});

const hasHistory = computed(() => (gameState.G.history?.length ?? 0) > 0);
const historyLabel = computed(() =>
  isActiveTurn.value
    ? 'Current turn'
    : `Turn ${historyTurn.value}, step ${historyTurnStep.value}/${
        gameLastTurn.value?.length ?? 1
      }`,
);

const score = computed(() => gameState.G.score);
const winner = computed(() => gameState.ctx.gameover?.winner);
useBotMatchTracking({
  level: props.level,
  pointsToWin: props.pointsToWin,
  winner,
  score,
});
const lastTurnSeen = computed(
  () => gameState.G.players?.[0]?.seenLatestTurn ?? true,
);
const botDone = computed(
  () => gameState.ctx.activePlayers?.[1] === 'resolution',
);
</script>

<template>
  <div v-if="!boardState">Loading...</div>
  <div v-else>
    <div class="player-info">
      <span />
      <span class="checked">You</span>
      <span class="score"
        >({{ score?.[0] ?? '?' }}) - ({{ score?.[1] ?? '?' }})</span
      >
      <span>Bot ({{ level }})</span>
      <span />
    </div>

    <div class="settings">
      <span class="muted">First to {{ pointsToWin }}</span>
      <Button
        label="New game"
        severity="secondary"
        size="small"
        @click="emit('new-game')"
      />
    </div>

    <div class="game-phase-text">
      <p v-if="winner === 0" class="game-over">You win!</p>
      <p v-else-if="winner === 1" class="game-over">The bot wins.</p>
      <p v-else-if="winner === -1" class="game-over">It's a tie!</p>
      <span v-else-if="!lastTurnSeen" class="info-message">
        <Button @click="replayLastTurn()" label="GO!" />
      </span>
      <p v-else-if="thinking" class="info-message">Bot is thinking...</p>
      <p v-else-if="botDone" class="info-message">
        The bot has its orders in. Your move.
      </p>
    </div>

    <BoardComponent
      :client="human.client"
      :state="boardState"
      :ctx="gameState.ctx"
      :config="gameState.G.config"
      :playerID="0"
      :showOrders="true"
      :isActiveTurn="isActiveTurn"
    />

    <div class="history-controls">
      <span class="history-label">{{ historyLabel }}</span>
      <div class="history-buttons">
        <ButtonStepper
          icon="pi pi-caret-left"
          aria-label="Back one step"
          :disabled="!hasHistory || (historyTurn <= 1 && historyTurnStep <= 1)"
          @click="decrementHistoryStep()"
        />
        <Button
          label="Replay last turn"
          icon="pi pi-replay"
          outlined
          size="small"
          :disabled="!hasHistory"
          @click="replayLastTurn()"
        />
        <ButtonStepper
          icon="pi pi-caret-right"
          aria-label="Forward one step"
          :disabled="isActiveTurn"
          @click="incrementHistoryStep()"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.player-info {
  display: grid;
  grid-template-columns: 1fr minmax(100px, 150px) auto minmax(100px, 150px) 1fr;
  justify-content: center;
  align-items: center;
  gap: 0.2rem;
}

.settings {
  display: flex;
  gap: 0.75rem;
  justify-content: center;
  align-items: center;
  margin: 0.5rem 0;
}

.muted {
  opacity: 0.7;
}

.score {
  white-space: nowrap;
}

.checked {
  color: var(--color-theme-primary);
  font-weight: bold;
}

.info-message {
  color: coral;
  display: flex;
  gap: 0.5rem;
  justify-content: center;
  align-items: center;
}

.game-phase-text {
  min-height: 1.6rem;
  padding: 0.2rem;
}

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

.game-over {
  font-size: 2rem;
  font-weight: bold;
  color: var(--color-theme-primary);
}
</style>
