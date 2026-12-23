<script setup lang="ts">
import { watch } from 'vue';
import { RouterLink, onBeforeRouteLeave, useRouter } from 'vue-router';

import { dismissWelcome, useAccountWelcome } from '@/composables/useWelcome';
import ExampleBoard from '@/views/howtoplay/ExampleBoard.vue';

const router = useRouter();
const { accountDismissed } = useAccountWelcome();

// following any link from here counts as dismissing the page
onBeforeRouteLeave(() => dismissWelcome());

// Clerk loads after the page does, so a signed-in user on a new device can
// land here before we know they've already dismissed it
watch(
  accountDismissed,
  (isDismissed) => {
    if (isDismissed) router.replace({ name: 'home' });
  },
  { immediate: true },
);
</script>

<template>
  <main class="welcome">
    <h1>Welcome to zug</h1>
    <p>
      A small chess-like game where both players simultaneously plan how all
      their pieces should move
    </p>
    <ExampleBoard />
    <ul>
      <li>Secretly plan an action for each of your pieces: move or push.</li>
      <li>Both players' actions play out together, in priority order.</li>
      <li>Get your pieces to the opponent's back row to score.</li>
    </ul>
    <div class="actions">
      <RouterLink class="p-button p-component" to="/tutorial/1">
        Try the tutorial
      </RouterLink>
      <RouterLink
        class="p-button p-component p-button-secondary"
        to="/practice"
      >
        Play a bot
      </RouterLink>
      <RouterLink
        class="p-button p-component p-button-secondary"
        :to="{ name: 'home' }"
        replace
      >
        Go to matches
      </RouterLink>
    </div>
  </main>
</template>

<style scoped>
.welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5rem;
  max-width: 600px;
  margin: 0 auto;
  text-align: center;
}

ul {
  margin: 0;
  padding-left: 1.5rem;
  font-size: 1.15rem;
  text-align: left;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
}
</style>
