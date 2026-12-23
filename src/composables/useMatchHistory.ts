import { computed, onScopeDispose, ref } from 'vue';
import { isEqual } from 'lodash';
import type { GObject } from '@/game/Game';
import type { SimulChessClient } from '@/game/App';
import type { ReactiveGameState } from '@/views/MatchView.vue';
import { useReplaySpeed } from '@/composables/useReplaySpeed';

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
  /** defaults to the replay speed setting */
  speedInMs?: number;
}

export type MatchHistory = ReturnType<typeof useMatchHistory>;

export function useMatchHistory({
  gameState,
  route,
  matchClientOne,
  showScoringAtGameOver = false,
}: MatchHistoryProps) {
  function endsOnScoringView(turn: number) {
    const { history } = gameState.G as GObject;
    const frames = history?.[turn - 1];
    return Boolean(
      showScoringAtGameOver &&
        gameState.ctx.gameover &&
        turn === history?.length &&
        frames?.[frames.length - 2]?.events?.some((e) => e.type === 'score'),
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
    stopPlayback();
    historyTurn.value++;
    historyTurnStep.value = 1;
  }
  // part way through a past turn, go back to its start; otherwise to the
  // start of the turn before
  function decrementHistoryTurn() {
    stopPlayback();
    if (isActiveTurn.value || historyTurnStep.value <= 1) historyTurn.value--;
    historyTurnStep.value = 1;
  }
  /** jump to the start of `turn` */
  function setHistoryTurn(turn: number) {
    stopPlayback();
    historyTurn.value = turn;
    historyTurnStep.value = 1;
  }
  function setHistoryLastTurn() {
    setHistoryTurn(gameState.G.history.length + 1);
  }

  // Only one playback runs at a time: each one takes a fresh id, and a
  // playback stops as soon as its id is no longer the current one.
  let playbackId = 0;
  let cancelSleep: (() => void) | null = null;
  const isPlaying = ref(false);
  function stopPlayback() {
    playbackId++;
    cancelSleep?.();
    isPlaying.value = false;
  }
  onScopeDispose(stopPlayback);

  // resolves early, without waiting out the delay, when playback is stopped
  const sleep = (delay: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(done, delay);
      function done() {
        clearTimeout(timer);
        cancelSleep = null;
        resolve();
      }
      cancelSleep = done;
    });
  const { stepDelayMs } = useReplaySpeed();
  async function animateTurn({
    startTurn,
    stepsBeforeEnd = 0,
    speedInMs,
  }: AnimateTurnArgs) {
    stopPlayback();
    const id = playbackId;
    const isCurrent = () => id === playbackId;
    isPlaying.value = true;
    while (
      historyTurn.value === startTurn &&
      historyTurnStep.value <= stepCount(startTurn) - stepsBeforeEnd
    ) {
      // read each step, so a change to the setting applies mid-replay
      await sleep(speedInMs ?? stepDelayMs.value);
      if (!isCurrent()) return;
      stepForward();
    }
    if (isCurrent()) isPlaying.value = false;
  }
  // The game records a turn as seen only while its player is still planning:
  // not once they've ended their turn or the game is over, and never for a
  // spectator (the move is refused, with an error). So this page also
  // remembers the latest turn it has replayed.
  const watchedTurn = ref(0);
  const latestTurnWatched = computed(() => {
    const turns = gameState.G.history?.length ?? 0;
    return turns > 0 && watchedTurn.value >= turns;
  });
  function markTurnSeen() {
    const { playerID, moves } = matchClientOne.client;
    if (
      playerID !== null &&
      playerID !== undefined &&
      !gameState.ctx.gameover &&
      gameState.ctx.activePlayers?.[playerID] === 'planning' &&
      !gameState.G.players?.[Number(playerID)]?.seenLatestTurn
    ) {
      moves.markTurnSeen();
    }
  }
  function replayLastTurn(
    animateTurnArgs: Omit<AnimateTurnArgs, 'startTurn'> = {},
  ) {
    const turn = gameState.G.history.length;
    watchedTurn.value = turn;
    markTurnSeen();
    setHistoryTurn(turn);
    return animateTurn({ startTurn: turn, ...animateTurnArgs });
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
  function stepForward() {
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
  // manual navigation takes over from any playback
  function incrementHistoryStep() {
    stopPlayback();
    stepForward();
  }
  function decrementHistoryStep() {
    stopPlayback();
    if (historyTurnStep.value > 1) historyTurnStep.value--;
    else if (historyTurnStep.value === 1 && historyTurn.value > 1) {
      historyTurn.value--;
      historyTurnStep.value = stepCount(historyTurn.value);
    }
  }
  function setHistoryStep(value: number) {
    stopPlayback();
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
    latestTurnWatched,
    isPlaying,
    animateTurn,
    stopPlayback,
    incrementHistoryStep,
    incrementHistoryTurn,
    decrementHistoryStep,
    decrementHistoryTurn,
    setHistoryStep,
    setHistoryTurn,
    setHistoryLastTurn,
    replayLastTurn,
  };
}
