<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import Button from 'primevue/button';
import BoardComponent from '@/components/BoardComponent.vue';
import ButtonStepper from '@/components/ButtonStepper.vue';
import ScoreBar, { type ScoreBarPlayer } from '@/components/ScoreBar.vue';
import { useZugClient } from '@/composables/useZugClient';
import { useMatchHistory } from '@/composables/useMatchHistory';
import { usePracticeBot } from '@/composables/usePracticeBot';
import { useBotMatchTracking } from '@/composables/useBotMatchTracking';
import { SimulChess, scoreWinner, type ZugGameObject } from '@/game/Game';
import { gameSetup } from '@/game/zugzwang/gameSetup';
import { DEFAULT_ZUG_CONFIG } from '@/game/zugzwang/config';
import type { BotLevel } from '@/game/bot';

const props = withDefaults(
  defineProps<{
    level: BotLevel;
    pointsToWin: number;
    // the human's seat; the bot takes the other one
    humanPlayer?: 0 | 1;
  }>(),
  { humanPlayer: 1 },
);

const emit = defineEmits<{ (e: 'new-game'): void }>();

const practiceGame: ZugGameObject = {
  ...SimulChess,
  setup: (ctx) => gameSetup(ctx, { config: DEFAULT_ZUG_CONFIG }),
  endIf: ({ G }) => scoreWinner(G, props.pointsToWin),
};

// fresh match on every mount (local matches are cached per matchID)
const matchID = `practice-${Date.now()}`;
const humanID = props.humanPlayer;
const botID = (1 - humanID) as 0 | 1;
const human = useZugClient(String(humanID) as '0' | '1', practiceGame, matchID);
const bot = useZugClient(String(botID) as '0' | '1', practiceGame, matchID);

const { thinking } = usePracticeBot(bot, toRef(props, 'level'));

const { gameState } = human;
const {
  boardState,
  isActiveTurn,
  historyTurn,
  historyTurnStep,
  turnStepCount,
  incrementHistoryStep,
  decrementHistoryStep,
  setHistoryLastTurn,
  replayLastTurn,
} = useMatchHistory({
  gameState,
  matchClientOne: human,
  showScoringAtGameOver: true,
});

const hasHistory = computed(() => (gameState.G.history?.length ?? 0) > 0);
const historyLabel = computed(() => {
  if (!isActiveTurn.value) {
    return `Turn ${historyTurn.value}, step ${historyTurnStep.value}/${turnStepCount.value}`;
  }
  return gameState.ctx.gameover ? 'End of game' : 'Current turn';
});

// by seat, for the score bar
const players = computed((): [ScoreBarPlayer, ScoreBarPlayer] => {
  const you = { name: 'You' };
  const bot = { name: `Bot (${props.level})` };
  return humanID === 0 ? [you, bot] : [bot, you];
});

const humanScore = computed(() => gameState.G.score?.[humanID]);
const botScore = computed(() => gameState.G.score?.[botID]);
const winner = computed(() => gameState.ctx.gameover?.winner);
// from the human's side, whichever seat they're in: 0 = human, 1 = bot
const result = computed(() => {
  if (winner.value === undefined) return undefined;
  if (winner.value === humanID) return 0;
  if (winner.value === botID) return 1;
  return -1;
});
useBotMatchTracking({
  level: props.level,
  pointsToWin: props.pointsToWin,
  winner: result,
  score: computed(
    () => gameState.G.score && { 0: humanScore.value, 1: botScore.value },
  ),
});
// the game can't record a turn as seen once it's over, so track the final one
const finalTurnWatched = ref(false);
const replay = () => {
  if (result.value !== undefined) finalTurnWatched.value = true;
  replayLastTurn();
};
const lastTurnSeen = computed(
  () =>
    finalTurnWatched.value ||
    (gameState.G.players?.[humanID]?.seenLatestTurn ?? true),
);
const botDone = computed(
  () => gameState.ctx.activePlayers?.[botID] === 'resolution',
);
</script>

<template>
  <div v-if="!boardState">Loading...</div>
  <div v-else>
    <ScoreBar
      :players="players"
      :score="boardState.score ?? gameState.G.score"
      :pointsToWin="pointsToWin"
    />

    <div class="game-phase-text">
      <p v-if="result === 0" class="game-over">You win!</p>
      <p v-else-if="result === 1" class="game-over">The bot wins.</p>
      <p v-else-if="result === -1" class="game-over">It's a tie!</p>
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
      :playerID="humanID"
      :showOrders="true"
      :isActiveTurn="isActiveTurn && result === undefined"
    />

    <div class="history-controls">
      <span class="history-label">{{ historyLabel }}</span>
      <div class="history-buttons" :class="{ 'halo-box': !lastTurnSeen }">
        <ButtonStepper
          icon="pi pi-caret-left"
          aria-label="Back one step"
          :disabled="!hasHistory || (historyTurn <= 1 && historyTurnStep <= 1)"
          @click="decrementHistoryStep()"
        />
        <Button
          label="Replay last turn"
          icon="pi pi-replay"
          size="small"
          :outlined="lastTurnSeen"
          :class="{ unseen: !lastTurnSeen }"
          :disabled="!hasHistory"
          @click="replay()"
        />
        <ButtonStepper
          icon="pi pi-caret-right"
          aria-label="Forward one step"
          :disabled="isActiveTurn"
          @click="incrementHistoryStep()"
        />
        <ButtonStepper
          icon="pi pi-fast-forward"
          aria-label="Go to current turn"
          :disabled="isActiveTurn"
          @click="setHistoryLastTurn()"
        />
      </div>
    </div>

    <div class="new-game">
      <Button
        label="New game"
        severity="secondary"
        size="small"
        @click="emit('new-game')"
      />
    </div>
  </div>
</template>

<style scoped>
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
  /* the halo (new turn to watch) follows the buttons' corners */
  border-radius: 6px;
}

.new-game {
  display: flex;
  justify-content: center;
  margin-top: 1rem;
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
