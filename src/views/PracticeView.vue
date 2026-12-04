<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import Button from 'primevue/button';
import SelectButton from 'primevue/selectbutton';
import BoardComponent from '@/components/BoardComponent.vue';
import { useZugClient } from '@/composables/useZugClient';
import { useMatchHistory } from '@/composables/useMatchHistory';
import { usePracticeBot } from '@/composables/usePracticeBot';
import { SimulChess, type ZugGameObject } from '@/game/Game';
import { gameSetup } from '@/game/zugzwang/gameSetup';
import { DEFAULT_ZUG_CONFIG } from '@/game/zugzwang/config';
import type { BotLevel } from '@/game/bot';

const practiceGame: ZugGameObject = {
  ...SimulChess,
  setup: (ctx) => gameSetup(ctx, { config: DEFAULT_ZUG_CONFIG }),
};

// fresh match on every visit (local matches are cached per matchID)
const matchID = `practice-${Date.now()}`;
const human = useZugClient('0', practiceGame, matchID);
const bot = useZugClient('1', practiceGame, matchID);

const LEVEL_KEY = 'zug-practice-level';
const levels: BotLevel[] = ['easy', 'normal', 'hard'];
const savedLevel = localStorage.getItem(LEVEL_KEY) as BotLevel | null;
const level = ref<BotLevel>(
  savedLevel && levels.includes(savedLevel) ? savedLevel : 'normal',
);
watch(level, (l) => l && localStorage.setItem(LEVEL_KEY, l));

const { thinking } = usePracticeBot(bot, level);

const { gameState } = human;
const { boardState, isActiveTurn, replayLastTurn } = useMatchHistory({
  gameState,
  matchClientOne: human,
});

const router = useRouter();
const score = computed(() => gameState.G.score);
const winner = computed(() => gameState.ctx.gameover?.winner);
const lastTurnSeen = computed(
  () => gameState.G.players?.[0]?.seenLatestTurn ?? true,
);
const botDone = computed(
  () => gameState.ctx.activePlayers?.[1] === 'resolution',
);
</script>

<template>
  <main v-if="!boardState">Loading...</main>
  <main v-else>
    <div class="player-info">
      <span />
      <span class="checked">You</span>
      <span class="score">({{ score?.[0] ?? '?' }}) - ({{ score?.[1] ?? '?' }})</span>
      <span>Bot</span>
      <span />
    </div>

    <div class="settings">
      <SelectButton
        v-model="level"
        :options="levels"
        :allowEmpty="false"
        aria-label="Bot difficulty"
      />
      <Button
        label="New game"
        severity="secondary"
        size="small"
        @click="router.go(0)"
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
  </main>
</template>

<style scoped>
main {
  text-align: center;
}

.player-info {
  display: grid;
  grid-template-columns: 1fr minmax(100px, 150px) auto minmax(100px, 150px) 1fr;
  justify-content: center;
  align-items: center;
  gap: 0.2rem;
}

.settings {
  display: flex;
  gap: 0.5rem;
  justify-content: center;
  align-items: center;
  margin: 0.5rem 0;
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

.game-over {
  font-size: 2rem;
  font-weight: bold;
  color: var(--color-theme-primary);
}
</style>
