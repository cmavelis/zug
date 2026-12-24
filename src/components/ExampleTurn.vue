<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import Button from 'primevue/button';

import { BoardDisplayV2 as BoardDisplay } from '@/components/BoardDisplay';
import { orderResolver } from '@/game/orders';
import { zb } from '@/game/zugzwang/boardNotation';
import { gameSetup } from '@/game/zugzwang/gameSetup';

// slower than a match's replay, to leave time to read the annotations
const STEP_MS = 3500;

// One annotation per recorded frame of the turn below. A frame shows the
// orders about to resolve, and their results show on the next one.
const ANNOTATIONS = [
  'Both players have secretly planned an action for each piece.',
  'The 1s go first. Both move straight ahead.',
  "Orange's 2 pushes diagonally, into its own 1.",
  "The push knocks red's 3 off the board. Its move back is blocked.",
  "Red's 3 is removed from play.",
  "Orange's 1 ends the turn in red's back row and scores!",
  'The scoring piece leaves the board, and the next turn begins.',
];

// played through the real rules, so the example can't drift from the game
const { config, history } = orderResolver({
  G: gameSetup(null, {
    config: {},
    initialState: {
      boardNotation: zb`
        |--|--|--|--|
        |a2|a1|--|--|
        |--|--|--|b1|
        |--|--|b3|--|
      `,
      orderNotation: 'a1mS,a2pSE,b1mN,b3mNW',
    },
  }),
});
const frames = history[0];

const step = ref(0);
// a new board for each replay, so pieces don't slide back to their start
const round = ref(0);
const frame = computed(() => frames[step.value]);
const orders = computed(() => Object.values(frame.value.orders).flat());

const isFinished = computed(() => step.value === frames.length - 1);

const isPlaying = ref(
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
);
let timer: ReturnType<typeof setInterval> | undefined;
watch(
  isPlaying,
  (playing) => {
    clearInterval(timer);
    if (!playing) return;
    timer = setInterval(() => {
      step.value++;
      if (isFinished.value) isPlaying.value = false;
    }, STEP_MS);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearInterval(timer));

const togglePlayback = () => {
  if (isFinished.value) {
    step.value = 0;
    round.value++;
  }
  isPlaying.value = !isPlaying.value;
};
</script>

<template>
  <section class="example-turn" aria-label="Example turn">
    <BoardDisplay
      :key="round"
      class="example-board"
      :board="config.board"
      :pieces="frame.pieces"
      :orders="orders"
      :events="frame.events"
    />
    <div class="annotations">
      <p class="annotation">{{ ANNOTATIONS[step] }}</p>
      <div class="playback">
        <Button
          size="small"
          :icon="isPlaying ? 'pi pi-pause' : 'pi pi-play'"
          :aria-label="isPlaying ? 'Pause example' : 'Play example'"
          @click="togglePlayback"
        />
        <span>{{ step + 1 }} / {{ frames.length }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.example-turn {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 2rem;
  width: 100%;
}

.example-board {
  --piece-move-duration: 1.5s;
  /* room for a piece pushed off the bottom */
  margin-bottom: var(--square-size);
}

/* fixed height, so the page doesn't jump as the text changes */
.annotations {
  display: flex;
  flex-direction: column;
  justify-content: center;
  height: calc(4 * var(--square-size));
  text-align: left;
}

.playback {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  margin-top: 1rem;
}

@media (max-width: 500px) {
  .example-turn {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 0;
  }

  .annotations {
    align-items: center;
    justify-content: flex-start;
    height: 8rem;
    text-align: center;
  }

  .annotation {
    flex: 1;
  }
}
</style>
