<script setup lang="ts">
import { BoardDisplayV2 as BoardDisplay } from '@/components/BoardDisplay';

interface ExampleBoardProps {
  highlightBackRow: boolean;
  showPlayerTwo: boolean;
}
const props = withDefaults(defineProps<ExampleBoardProps>(), {
  highlightBackRow: false,
  showPlayerTwo: true,
});

const pieces = [0, 1, 2, 3].map((x) => ({
  id: x,
  owner: 0 as 0 | 1,
  position: { x, y: 0 },
  isDefending: false,
  priority: x + 1,
}));

const piecesPlayerTwo = [0, 1, 2, 3].map((x) => ({
  id: x,
  owner: 1 as 0 | 1,
  position: { x, y: 3 },
  isDefending: false,
  priority: x + 1,
}));

const allPieces = props.showPlayerTwo ? pieces.concat(piecesPlayerTwo) : pieces;

const highlightedCells = props.highlightBackRow ? [12, 13, 14, 15] : [];
</script>

<template>
  <div class="board-wrapper">
    <BoardDisplay
      :pieces="allPieces"
      :board="{ x: 4, y: 4 }"
      :orders="[]"
      :highlighted-cells="highlightedCells"
    />
  </div>
</template>

<style scoped>
.board-wrapper {
  display: flex;
  justify-content: center;
}
</style>
