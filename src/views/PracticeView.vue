<script setup lang="ts">
import { ref, watch } from 'vue';
import Button from 'primevue/button';
import InputNumber from 'primevue/inputnumber';
import SelectButton from 'primevue/selectbutton';
import TutorialNav from '@/components/TutorialNav.vue';
import PracticeMatch from '@/components/PracticeMatch.vue';
import { dismissWelcome } from '@/composables/useWelcome';
import { DEFAULT_POINTS_TO_WIN } from '@/game/Game';
import type { BotLevel } from '@/game/bot';

const LEVEL_KEY = 'zug-practice-level';
const POINTS_KEY = 'zug-practice-points';
const levels: BotLevel[] = ['easy', 'normal', 'hard'];

const savedLevel = localStorage.getItem(LEVEL_KEY) as BotLevel | null;
const level = ref<BotLevel>(
  savedLevel && levels.includes(savedLevel) ? savedLevel : 'normal',
);
watch(level, (l) => l && localStorage.setItem(LEVEL_KEY, l));

const savedPoints = Number(localStorage.getItem(POINTS_KEY));
const pointsToWin = ref<number>(
  savedPoints >= 1 && savedPoints <= 20 ? savedPoints : DEFAULT_POINTS_TO_WIN,
);
watch(pointsToWin, (p) => p && localStorage.setItem(POINTS_KEY, String(p)));

// bump to mount a fresh match; 0 = setup screen
const gameKey = ref(0);
const startGame = () => {
  dismissWelcome();
  gameKey.value++;
};
const backToSetup = () => (gameKey.value = 0);
</script>

<template>
  <TutorialNav />
  <main>
    <PracticeMatch
      v-if="gameKey"
      :key="gameKey"
      :level="level"
      :pointsToWin="pointsToWin"
      @new-game="backToSetup"
    />
    <section v-else class="setup">
      <h1>Practice</h1>
      <p>Play a game against a bot.</p>
      <div class="config-item">
        <span>Bot difficulty</span>
        <SelectButton
          v-model="level"
          :options="levels"
          :allowEmpty="false"
          aria-label="Bot difficulty"
        />
      </div>
      <div class="config-item">
        <label for="points-to-win">Points to win</label>
        <InputNumber
          v-model="pointsToWin"
          inputId="points-to-win"
          showButtons
          :min="1"
          :max="20"
          :allowEmpty="false"
          inputClass="points-input"
        />
      </div>
      <Button label="Start game" @click="startGame" />
    </section>
  </main>
</template>

<style scoped>
main {
  text-align: center;
}

.setup {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.config-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  width: 100%;
  max-width: 360px;
}
</style>

<style>
.points-input {
  width: 4rem;
  text-align: center;
}
</style>
