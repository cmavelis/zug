import { computed, ref } from 'vue';
import { isEqual } from 'lodash';
import type { GObject } from '@/game/Game';
import type { SimulChessClient } from '@/game/App';
import type { ReactiveGameState } from '@/views/MatchView.vue';

interface MatchHistoryProps {
  gameState: ReactiveGameState;
  route?: any;
  matchClientOne: SimulChessClient;
  /**
   * Once the game is over, show the final turn's scoring frame (the pieces
   * that ended the game, still on the board) as the current view. The turn's
   * last frame, with those pieces already removed, is then skipped.
   */
  showScoringAtGameOver?: boolean;
}

interface AnimateTurnArgs {
  startTurn: number;
  stepsBeforeEnd?: number;
  speedInMs?: number;
}

export type MatchHistory = ReturnType<typeof useMatchHistory>;

export function useMatchHistory({
  gameState,
  route,
  matchClientOne,
  showScoringAtGameOver = false,
}: MatchHistoryProps) {
  // whether `turn`'s last two frames are replaced by the game-over view
  function endsOnScoringView(turn: number) {
    const { history } = gameState.G as GObject;
    return Boolean(
      showScoringAtGameOver &&
        gameState.ctx.gameover &&
        turn === history?.length &&
        history[turn - 1].length >= 3,
    );
  }
  /** the steps of `turn` that history navigation visits */
  function stepCount(turn: number) {
    const frames = gameState.G.history?.[turn - 1]?.length ?? 0;
    return endsOnScoringView(turn) ? frames - 2 : frames;
  }

  const historyTurn = ref<number>(
    route?.query?.turn ? Number(route.query.turn) : 1,
  );
  function incrementHistoryTurn() {
    historyTurn.value++;
    setHistoryStep(1);
  }
  function decrementHistoryTurn() {
    historyTurn.value--;
    setHistoryStep(1);
  }
  function setHistoryTurn(turn: number) {
    historyTurn.value = turn;
  }
  function setHistoryLastTurn() {
    setHistoryTurn(gameState.G.history.length + 1);
    setHistoryStep(1);
  }

  const sleep = (delay: number) =>
    new Promise((resolve) => setTimeout(resolve, delay));
  async function animateTurn({
    startTurn,
    stepsBeforeEnd = 0,
    speedInMs = 800,
  }: AnimateTurnArgs) {
    while (
      historyTurn.value === startTurn &&
      historyTurnStep.value <= stepCount(startTurn) - stepsBeforeEnd
    ) {
      await sleep(speedInMs);
      incrementHistoryStep();
    }
  }
  // the game can't record a turn as seen once it's over, so track the final one
  const finalTurnWatched = ref(false);
  function replayLastTurn(
    animateTurnArgs: Omit<AnimateTurnArgs, 'startTurn'> = {},
  ) {
    if (gameState.ctx.gameover) {
      finalTurnWatched.value = true;
    } else {
      matchClientOne.client.moves.markTurnSeen();
    }
    setHistoryTurn(gameState.G.history.length);
    setHistoryStep(1);
    return animateTurn({
      startTurn: gameState.G.history.length,
      ...animateTurnArgs,
    });
  }

  const gameLastTurn = computed(() => {
    if (isEqual(gameState.G, {})) {
      return null;
    }
    const { history } = gameState.G as GObject;
    if (history.length > 0) {
      return history[historyTurn.value - 1];
    }
    return null;
  });
  const historyTurnStep = ref(
    route?.query?.step ? Number(route.query.step) : 1,
  );
  const turnStepCount = computed(() => stepCount(historyTurn.value));
  function incrementHistoryStep() {
    if (gameLastTurn.value && historyTurnStep.value < turnStepCount.value)
      historyTurnStep.value++;
    else if (
      gameLastTurn.value &&
      historyTurnStep.value >= turnStepCount.value &&
      historyTurn.value <= gameState.G.history.length
    ) {
      historyTurn.value++;
      historyTurnStep.value = 1;
    }
  }
  function decrementHistoryStep() {
    if (historyTurnStep.value > 1) historyTurnStep.value--;
    else if (historyTurnStep.value === 1 && historyTurn.value > 1) {
      historyTurn.value--;
      historyTurnStep.value = stepCount(historyTurn.value);
    }
  }
  function setHistoryStep(value: number) {
    historyTurnStep.value = value;
  }

  const isActiveTurn = computed(() => {
    const { history } = gameState.G as GObject;

    return history && historyTurn.value > history.length;
  });

  const boardState = computed(() => {
    if (isActiveTurn.value) {
      const { history } = gameState.G as GObject;
      if (endsOnScoringView(history?.length)) {
        const finalTurn = history[history.length - 1];
        return finalTurn[finalTurn.length - 2];
      }
      return gameState.G;
    }
    if (gameLastTurn.value) {
      return gameLastTurn.value[historyTurnStep.value - 1];
    }
    return null;
  });

  return {
    boardState,
    gameLastTurn,
    isActiveTurn,
    historyTurn,
    historyTurnStep,
    turnStepCount,
    finalTurnWatched,
    animateTurn,
    incrementHistoryStep,
    incrementHistoryTurn,
    decrementHistoryStep,
    decrementHistoryTurn,
    setHistoryStep,
    setHistoryLastTurn,
    replayLastTurn,
  };
}
