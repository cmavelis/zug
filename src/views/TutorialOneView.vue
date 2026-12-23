<script setup lang="ts">
import BoardComponent from '@/components/BoardComponent.vue';
import { useZugClient } from '@/composables/useZugClient';
import { fullOneMoveTutorial } from '@/game/zugzwang/tutorialGames';
import Content from './howtoplay/tutorial-one.md';
import SolutionContent from './howtoplay/tutorial-one-solution.md';

import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';

import Button from 'primevue/button';
import { useMatchHistory } from '@/composables/useMatchHistory';
import TutorialNav from '@/components/TutorialNav.vue';
import HistoryControls from '@/components/HistoryControls.vue';
import { useTutorialSolution } from '@/composables/useTutorialSolution';

const router = useRouter();

const boardStateOne = useZugClient('0', fullOneMoveTutorial);
const boardStateTwo = useZugClient('1', fullOneMoveTutorial);

// automatically end turn for empty player 2 slot
watch(boardStateTwo.gameState, (gameState) => {
  const { ctx } = gameState;
  if (!ctx.activePlayers) {
    return;
  }
  if (ctx.activePlayers[0] == 'planning') {
    boardStateOne.client.moves.endTurn();
  }
});

const gameOver = computed(() => boardStateTwo.gameState.ctx.gameover);
const scoringText = computed(() => {
  const score = boardStateTwo.gameState.G.score[1];
  let text = `You scored ${score}.`;
  switch (score) {
    case 1:
      text += ' Can you score another?';
      break;
    case 2:
      text += ' Nicely done!';
      break;
    default:
      text += ' Try again!';
  }
  return text;
});
// the turn ends the game, so its replay stops on the scoring frame
const history = useMatchHistory({
  gameState: boardStateTwo.gameState,
  matchClientOne: boardStateTwo,
  showScoringAtGameOver: true,
});
const { boardState, isActiveTurn } = history;
// however the turn ended (on the board or by "Show solution"), play it back
watch(gameOver, (over) => {
  if (over) history.replayLastTurn();
});

const { showSolution, handleShowSolution } = useTutorialSolution(
  boardStateTwo,
  'b2pNW,b3mN,b4pS,b1r1',
);
</script>

<template>
  <TutorialNav />
  <h1 class="layout">Tutorial 1</h1>
  <section class="md-content">
    <Content></Content>
  </section>
  <br />
  <section class="layout">
    <div class="p-buttonset">
      <Button
        @click="router.go(0)"
        label="Reset tutorial"
        :disabled="!gameOver"
        severity="secondary"
      ></Button>
      <Button @click="handleShowSolution()" label="Show solution"></Button>
    </div>
    <BoardComponent
      v-if="boardState"
      :client="boardStateTwo.client"
      :state="boardState"
      :ctx="boardStateTwo.gameState.ctx"
      :config="boardStateTwo.gameState.G.config"
      :playerID="boardStateTwo.playerID.value"
      :showOrders="boardStateTwo.showOrders.value"
      :isActiveTurn="isActiveTurn"
    />
    <HistoryControls
      :history="history"
      :gameState="boardStateTwo.gameState"
      :playerID="boardStateTwo.playerID.value"
    />
    <section v-if="showSolution" class="md-content">
      <SolutionContent></SolutionContent>
    </section>
    <h3 v-if="gameOver">{{ scoringText }}</h3>
  </section>
</template>

<style scoped>
.layout {
  text-align: center;
}
</style>
