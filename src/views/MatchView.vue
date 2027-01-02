<script setup lang="ts">
import {
  computed,
  ref,
  onMounted,
  onUnmounted,
  watch,
  type Ref,
  shallowReactive,
} from 'vue';
import { useRoute } from 'vue-router';

import type { ClientState } from 'boardgame.io/dist/types/src/client/client';
import type { Ctx, FilteredMetadata } from 'boardgame.io/dist/types/src/types';
import Button from 'primevue/button';
import ToggleButton from 'primevue/togglebutton';
import { useToast } from '@/composables/useToast';
import { useErrorHandler } from '@/composables/useErrorHandler';
import axios from 'axios';

import BoardComponent from '@/components/BoardComponent.vue';
import { useWindowFocus } from '@/composables/useWindowFocus';
import { SimulChessClient } from '@/game/App';
import { DEFAULT_POINTS_TO_WIN, type GObject } from '@/game/Game';
import { store } from '@/store';

import { getNotificationSound } from '@/utils/notificationSound';
import { useTurnSound } from '@/composables/useTurnSound';
import {
  startTitleNotification,
  stopTitleNotification,
} from '@/utils/titleAnimation';
import GuestJoinForm from '@/components/GuestJoinForm.vue';
import MatchInvite from '@/components/MatchInvite.vue';
import ScoreBar, { type ScoreBarPlayer } from '@/components/ScoreBar.vue';
import { useMatch } from '@/composables/useMatch';
import { getServerURL } from '@/utils';
import ButtonStepper from '@/components/ButtonStepper.vue';
import HistoryControls from '@/components/HistoryControls.vue';
import ReplaySpeedToggle from '@/components/ReplaySpeedToggle.vue';
import { useMatchLink } from '@/composables/useMatchLink';
import { useClerkUser } from '@/composables/useClerkUser';
import { useUser } from '@/composables/useUser';
import { useMatchHistory } from '@/composables/useMatchHistory';
import { useMatchCredentials } from '@/composables/useMatchCredentials';
import { useMatchVisibility } from '@/composables/useMatchVisibility';

const { clerkUsername } = useClerkUser();
const { userName, userType } = useUser();

const windowHasFocus = useWindowFocus();
const toast = useToast();
const { handleError } = useErrorHandler();

watch(windowHasFocus, (newFocus) => {
  if (newFocus) {
    stopTitleNotification();
  }
});

export interface ReactiveGameState {
  G: GObject;
  ctx: Ctx;
}

const route = useRoute();
let playerIDDefault: number | null = null;

if (route.query.player) {
  if ([1, 2].includes(Number(route.query.player))) {
    playerIDDefault = Number(route.query.player) - 1;
  } else {
    store.setIsDebug();
  }
}
const playerID = ref<number | null>(playerIDDefault);
const isPlayerSelected = computed(() => {
  return playerID.value === 0 || playerID.value === 1;
});

let matchID: string;

if (typeof route.params.matchID === 'string') {
  matchID = route.params.matchID;
} else {
  matchID = route.params.matchID[0];
}
const { copyLink } = useMatchLink(matchID);
const { joinStatus, requestJoinMatch, localMatchData } = useMatch(matchID);

/**
 * TODO: allow side-by-side clients in testing matches or while spectating (playerID=null)
 */
const matchClientOne = new SimulChessClient(
  playerID.value === null ? playerID.value : String(playerID.value),
  matchID,
  localMatchData?.token ?? '',
);

watch(playerID, () => {
  matchClientOne.client.updatePlayerID(
    playerID.value === null ? playerID.value : String(playerID.value),
  );
});

onUnmounted(() => {
  matchClientOne.client.stop();
  stopTitleNotification();
});

const gameState: ReactiveGameState = shallowReactive({
  G: {} as GObject,
  ctx: {} as Ctx,
});
const gameStateLoaded = ref(false);
const matchData: Ref<FilteredMetadata | undefined> = ref(undefined);
const updateGameState = (state: ClientState<{ G: GObject; ctx: Ctx }>) => {
  matchData.value = matchClientOne.client.matchData;
  if (state) {
    gameStateLoaded.value = true;
    gameState.G = state.G as unknown as GObject;
    gameState.ctx = state.ctx;
  } else {
    console.warn('A null game state update was received');
  }
};
matchClientOne.client.subscribe(updateGameState);

// like bot matches, a finished game ends on its scoring frame
const history = useMatchHistory({
  gameState,
  route,
  matchClientOne,
  showScoringAtGameOver: true,
});
const {
  boardState,
  gameLastTurn,
  isActiveTurn,
  historyTurn,
  historyTurnStep,
  turnStepCount,
  animateTurn,
  incrementHistoryStep,
  incrementHistoryTurn,
  decrementHistoryStep,
  decrementHistoryTurn,
  setHistoryStep,
  setHistoryTurn,
  setHistoryLastTurn,
  replayLastTurn,
} = history;

const { assignPlayer, credentialStatus } = useMatchCredentials({
  matchID,
  matchClient: matchClientOne,
  playerID,
});
useMatchVisibility(matchID, playerID);

watch([gameStateLoaded, userName], () => {
  if (!gameStateLoaded.value) {
    return;
  }
  if (!playerIDDefault) {
    // determine player # from user, set automatically
    const joinedPlayerID = matchClientOne.client.matchData?.findIndex(
      (player) => player.name && player.name === userName.value,
    );
    if (joinedPlayerID !== undefined && joinedPlayerID >= 0) {
      assignPlayer(joinedPlayerID);
    }
  }
  // if not deeplink, update the history to last turn
  if (!route.query.turn) {
    setHistoryLastTurn();
  }
});

const canJoin = computed(() => {
  const openPlayerSlot = matchData.value?.some(
    (player) => player.name === undefined,
  );
  return (
    playerID.value === null &&
    credentialStatus.value === 'idle' &&
    !gameLastTurn.value &&
    openPlayerSlot
  );
});

const handleJoin = () => {
  requestJoinMatch(matchID)
    .then((resp) => {
      if (resp) {
        playerID.value = Number(resp.playerID);
        location.reload();
      } else {
        toast.add({
          severity: 'error',
          summary: 'Error',
          detail: 'There was a problem joining the match',
        });
      }
    })
    .catch((e) => {
      console.error(e);
      toast.add({
        severity: 'error',
        summary: 'Error',
        detail: 'There was a problem joining the match',
      });
    });
};

const serverURL = getServerURL();
const handlePoke = async () => {
  try {
    const resp = await axios.post(`${serverURL}/games/zug/${matchID}/poke`, {
      playerID: playerID.value === 0 ? 1 : 0,
    });
    if (resp.status === 200) {
      const { data } = resp;
      if (data.error) {
        toast.add({
          severity: 'error',
          summary: data.error,
          detail: 'Try again tomorrow?',
        });
      } else {
        toast.add({
          summary: 'Poked!',
        });
      }
    }
  } catch (e) {
    handleError(e, 'Could not find a way to poke your opponent.');
  }
};

const gamePhase = computed(() => {
  if (playerID.value === null) {
    return 'spectate';
  }
  if (gameState.ctx.activePlayers) {
    return gameState.ctx.activePlayers[playerID.value] || '?';
  } else {
    return 'end';
  }
});

const winner = computed(() => {
  if (gameState.ctx.gameover && matchData.value) {
    if (gameState.ctx.gameover.winner === -1) {
      return 'tie';
    }
    return matchData.value[gameState.ctx.gameover?.winner].name;
  }
  return false;
});

// follows the history view, so reviewing an old turn shows the score at that point
const displayedScore = computed(
  () => boardState.value?.score ?? gameState.G.score,
);

const players = computed(
  () =>
    [0, 1].map((id) => ({
      name: matchData.value?.[id]?.name ?? `player ${id + 1}`,
      online: Boolean(matchData.value?.[id]?.isConnected),
      isYou: playerID.value === id,
      // signed-in players know their name; a guest's may be random
      tag: playerID.value === id && userType.value === 'guest' ? 'you' : '',
    })) as [ScoreBarPlayer, ScoreBarPlayer],
);

const opponentWaiting = computed(() => {
  if (!gameState.ctx.activePlayers) {
    return false;
  }
  const opponentPlayerID = playerID.value === 1 ? 0 : 1;
  return gameState.ctx.activePlayers[opponentPlayerID] === 'resolution';
});

const extras = ref(false);

// "your turn" sound, if turned on in Settings
const { soundEnabled } = useTurnSound();
getNotificationSound(store.zugUsername).then((notificationSound) => {
  const audio = new Audio(notificationSound);
  audio.volume = 0.75;
  watch(
    () => gamePhase.value,
    (newPhase, oldPhase) => {
      if (newPhase === 'planning' && oldPhase === 'resolution') {
        if (!windowHasFocus.value) {
          if (soundEnabled.value) audio.play().catch(() => {});
          startTitleNotification('Your turn!');
        }
      } else if (newPhase !== 'planning') {
        // turn taken or game over, even if the page never saw itself focused
        stopTitleNotification();
      }
    },
  );
});
</script>

<template>
  <main v-if="!gameStateLoaded">Loading...</main>
  <main v-else>
    <div v-if="canJoin">
      <Button v-if="clerkUsername" label="Join" @click="handleJoin" />
      <GuestJoinForm
        v-else
        :joining="joinStatus === 'loading'"
        @join="handleJoin"
      />
      <p>{{ joinStatus }}</p>
    </div>
    <div class="player-info">
      <ScoreBar
        :players="players"
        :score="displayedScore"
        :pointsToWin="DEFAULT_POINTS_TO_WIN"
      />
      <!-- always rendered, so entering history doesn't shift the board -->
      <div
        class="score-caption"
        :style="{ visibility: isActiveTurn ? 'hidden' : 'visible' }"
      >
        score at turn {{ historyTurn }}, step {{ historyTurnStep }}
      </div>
    </div>
    <div class="game-phase-text">
      <p v-if="credentialStatus === 'loading'">Loading your player...</p>
      <p v-else-if="credentialStatus === 'failed'" class="info-message">
        Couldn't verify you as a player in this match, so you're viewing as a
        spectator. Try reloading.
      </p>
      <p v-else-if="gamePhase === 'spectate'">You are spectating this game</p>
      <span v-else-if="gamePhase === 'resolution'" class="info-message">
        <span>Waiting for opponent to finish turn...</span>
        <button @click="handlePoke">poke?</button>
      </span>
      <p v-else-if="opponentWaiting" class="info-message">
        Your opponent is waiting for you to finish...
      </p>
      <p class="game-over" v-else-if="winner === 'tie'">It's a tie!</p>
      <p class="game-over" v-else-if="winner">{{ winner }} wins!</p>
    </div>
    <!-- a past turn's orders are public, so spectators see those too -->
    <BoardComponent
      v-if="boardState !== null"
      :client="matchClientOne.client"
      :state="boardState"
      :ctx="gameState.ctx"
      :config="gameState.G.config"
      :playerID="playerID"
      :showOrders="isPlayerSelected || !isActiveTurn"
      :isActiveTurn="isActiveTurn"
    />

    <HistoryControls
      :history="history"
      :gameState="gameState"
      :playerID="playerID"
    />

    <div class="match-actions">
      <ToggleButton
        v-model="extras"
        size="small"
        onLabel="Hide extras"
        offLabel="Show extras"
        inputId="extras"
      />
      <MatchInvite :matchID="matchID" />
    </div>

    <div v-if="extras">
      <ReplaySpeedToggle />
      <div style="margin: 4px 0">
        <Button
          icon="pi pi-link"
          outlined
          @click="
            copyLink({
              query: {
                turn: String(historyTurn),
                step: String(historyTurnStep),
              },
            })
          "
          size="small"
          label="HISTORY"
          iconPos="right"
        />
      </div>
      <div class="history-stepper-row">
        <span class="p-buttonset nowrap">
          <ButtonStepper
            icon="pi pi-fast-backward"
            @click="setHistoryTurn(1)"
          />
          <ButtonStepper
            icon="pi pi-step-backward"
            @click="decrementHistoryTurn()"
            :disabled="historyTurn <= 1 && historyTurnStep <= 1"
          />
          <ButtonStepper icon="pi pi-replay" @click="replayLastTurn()" />
        </span>
        <span class="history-order-number-display">{{
          `${winner && isActiveTurn ? 'END' : historyTurn}/${
            (gameState.G?.history?.length || 0) + (winner ? 0 : 1)
          }`
        }}</span>
        <span class="p-buttonset nowrap">
          <ButtonStepper
            icon="pi pi-caret-right"
            @click="animateTurn({ startTurn: historyTurn })"
          />
          <ButtonStepper
            icon="pi pi-step-forward"
            @click="incrementHistoryTurn()"
            :disabled="isActiveTurn"
          />
          <ButtonStepper
            icon="pi pi-fast-forward"
            @click="setHistoryLastTurn()"
          />
        </span>
      </div>
      <div>
        {{
          winner && isActiveTurn
            ? 'END'
            : `TURN ${historyTurn} STEP ${historyTurnStep}`
        }}
      </div>
      <div class="history-stepper-row">
        <span class="p-buttonset nowrap">
          <ButtonStepper
            icon="pi pi-step-backward"
            @click="setHistoryStep(1)"
          />
          <ButtonStepper
            icon="pi pi-caret-left"
            @click="decrementHistoryStep()"
          />
        </span>
        <span class="history-order-number-display">{{ historyTurnStep }}</span>
        <span class="p-buttonset nowrap">
          <ButtonStepper
            icon="pi pi-caret-right"
            @click="incrementHistoryStep()"
          />
          <ButtonStepper
            icon="pi pi-step-forward"
            @click="setHistoryStep(turnStepCount || 1)"
          />
        </span>
      </div>
    </div>
    <div v-if="extras && gameState.G.config" class="match-settings">
      <p>match settings</p>
      <!--prettier-ignore-->
      <pre>{{JSON.stringify(gameState.G.config, null, 2).trim()}}</pre>
    </div>
  </main>
</template>

<style scoped>
main {
  padding: 1rem 0;
}

.score-caption {
  font-size: 0.8rem;
  color: var(--color-text);
}

.match-actions {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.info-message {
  color: coral;
  display: flex;
  gap: 0.5rem;
  justify-content: center;
  align-items: center;
}

.history-stepper-row {
  display: flex;
  justify-content: center;
  align-items: center;
  /* rapid taps shouldn't zoom the page or select the turn counter */
  touch-action: manipulation;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

.history-order-number-display {
  display: inline-block;
  padding: 0 0.5rem;
  font-size: 1.2rem;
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

.match-settings {
  display: flex;
  flex-direction: column;
  justify-content: center;
  text-align: left;
  align-items: center;
}
</style>
