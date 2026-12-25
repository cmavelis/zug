<script setup lang="ts">
/**
 * Both players and the score in one bar. Each player gets a row of empty
 * pips, one per point needed to win, that fill in their colour as they
 * score, from their name toward the middle.
 */
import { computed } from 'vue';

export interface ScoreBarPlayer {
  name: string;
  /** leave undefined to hide the online indicator (e.g. a bot) */
  online?: boolean;
  /** bold name */
  isYou?: boolean;
  /** small pill after the name, e.g. "you" for a guest with a random name */
  tag?: string;
}

const props = defineProps<{
  /** indexed by seat: player one (0) on the left, player two (1) on the right */
  players: [ScoreBarPlayer, ScoreBarPlayer];
  score?: { [playerID: number]: number };
  pointsToWin: number;
}>();

// past this many pips, they shrink and wrap onto a second row
const ONE_ROW_MAX = 8;

const sides = computed(() =>
  props.players.map((player, seat) => {
    const points = props.score?.[seat] ?? 0;
    // a final turn can overshoot the target: show every point scored
    const pipCount = Math.max(props.pointsToWin, points);
    return { ...player, seat, points, pipCount };
  }),
);

const compact = computed(() =>
  sides.value.some((side) => side.pipCount > ONE_ROW_MAX),
);
const pipsPerRow = computed(() => {
  const most = Math.max(...sides.value.map((side) => side.pipCount));
  return compact.value ? Math.ceil(most / 2) : most;
});

const summary = computed(() => {
  const [one, two] = sides.value;
  return `Score: ${one.name} ${one.points}, ${two.name} ${two.points}. First to ${props.pointsToWin}.`;
});
</script>

<template>
  <div
    class="score-bar"
    :class="{ compact }"
    :style="{ '--pips-per-row': pipsPerRow }"
    role="group"
    :aria-label="summary"
  >
    <template v-for="side in sides" :key="side.seat">
      <div
        :class="[
          'player',
          side.seat === 0 ? 'player-one' : 'player-two',
          { you: side.isYou },
        ]"
      >
        <span
          v-if="side.online !== undefined"
          :class="{ status: true, online: side.online }"
          :title="side.online ? 'Online' : 'Offline'"
          :aria-label="side.online ? 'Online' : 'Offline'"
          role="img"
        />
        <span class="name" :title="side.name">{{ side.name }}</span>
        <span v-if="side.tag" class="tag">{{ side.tag }}</span>
      </div>
      <div
        :class="['pips', side.seat === 0 ? 'pips-one' : 'pips-two']"
        :title="`${side.points} of ${pointsToWin}`"
        aria-hidden="true"
      >
        <span
          v-for="pip in side.pipCount"
          :key="pip"
          :class="{ pip: true, filled: pip <= side.points }"
          data-test="pip"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.score-bar {
  --pip-size: 0.8rem;
  --pip-gap: 0.25rem;
  /* lets the contents adapt to the bar's width, e.g. beside the share buttons */
  container-type: inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto minmax(0, 1fr);
  grid-template-areas: 'player-one pips-one pips-two player-two';
  align-items: center;
  column-gap: 0.6rem;
  max-width: 520px;
  margin: 0 auto;
  padding: 0.4rem 0.75rem;
  /* same surface as the board's side panels */
  border-radius: 0.25rem;
  background-color: rgba(255, 255, 255, 0.05);
}

.score-bar.compact {
  --pip-size: 0.55rem;
  --pip-gap: 0.2rem;
}

.player {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}

.player-one {
  grid-area: player-one;
  justify-content: flex-start;
  color: var(--color-player-one);
}

/* mirrored: online dot on the outer edge, tag toward the middle */
.player-two {
  grid-area: player-two;
  flex-direction: row-reverse;
  justify-content: flex-start;
  color: var(--color-player-two);
}

.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.player.you .name {
  font-weight: bold;
}

.tag {
  flex-shrink: 0;
  font-size: 0.7rem;
  line-height: 1;
  padding: 0.1rem 0.3rem;
  border: 1px solid currentColor;
  border-radius: 999px;
}

.status {
  flex-shrink: 0;
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background-color: grey;
}

.status.online {
  background-color: var(--color-online);
  box-shadow: 0 0 4px var(--color-online);
}

.pips {
  /* max-width counts pips only, not the divider's padding and border */
  box-sizing: content-box;
  display: flex;
  flex-wrap: wrap;
  gap: var(--pip-gap);
  /* +1px absorbs rounding, which would otherwise wrap a full row */
  max-width: calc(
    var(--pips-per-row) * (var(--pip-size) + var(--pip-gap)) - var(--pip-gap) +
      1px
  );
}

.pips-one {
  grid-area: pips-one;
  color: var(--color-player-one);
}

/* fills from the right, so both sides fill toward the middle */
.pips-two {
  grid-area: pips-two;
  flex-direction: row-reverse;
  color: var(--color-player-two);
  padding-left: 0.6rem;
  border-left: 1px solid var(--color-border);
}

.pip {
  box-sizing: border-box;
  width: var(--pip-size);
  height: var(--pip-size);
  border-radius: 50%;
  border: 2px solid currentColor;
  opacity: 0.55;
}

.pip.filled {
  background-color: currentColor;
  opacity: 1;
}

/* narrow bar (phones): give the names more room */
@container (max-width: 340px) {
  .tag {
    display: none;
  }

  .pips {
    --pip-size: 0.6rem;
    --pip-gap: 0.2rem;
  }
}
</style>
