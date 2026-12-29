<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  RouterLink,
  onBeforeRouteLeave,
  useRoute,
  useRouter,
} from 'vue-router';

import { openLobbyForVisit, useAccountWelcome } from '@/composables/useWelcome';
import ExampleTurn from '@/components/ExampleTurn.vue';

const router = useRouter();
// sent here from the home page, rather than opening /welcome directly
const wasRedirected = useRoute().redirectedFrom?.name === 'home';
const { accountDismissed } = useAccountWelcome();

// "Find a match" has to reach the lobby, though the page isn't dismissed until
// a match starts
onBeforeRouteLeave((to) => {
  if (to.name === 'home') openLobbyForVisit();
});

// Clerk loads after the page does, so a signed-in user on a new device can
// be sent here before we know they've already dismissed it
watch(
  accountDismissed,
  (isDismissed) => {
    if (isDismissed && wasRedirected) router.replace({ name: 'home' });
  },
  { immediate: true },
);

// on small screens the buttons start below the fold, with nothing to suggest
// there's more, so point to them until they've been on screen
const actions = ref<HTMLElement>();
const showScrollHint = ref(false);
let observer: IntersectionObserver | undefined;
onMounted(() => {
  observer = new IntersectionObserver(
    ([entry]) => {
      showScrollHint.value = !entry.isIntersecting;
      if (entry.isIntersecting) observer?.disconnect();
    },
    { threshold: 0.5 },
  );
  if (actions.value) observer.observe(actions.value);
});
onBeforeUnmount(() => observer?.disconnect());

const scrollToActions = () => {
  const reduceMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;
  actions.value?.scrollIntoView({
    behavior: reduceMotion ? 'auto' : 'smooth',
    block: 'center',
  });
};
</script>

<template>
  <main class="welcome">
    <h1>Welcome to zug!</h1>
    <p>
      <em>
        A small chess-like game where both players simultaneously plan how all
        their pieces should move.</em
      >
      <br />
      <br />
      Challenge a friend and puzzle over moves throughout the week, or go
      head-to-head in one sitting.
    </p>
    <ExampleTurn />
    <div ref="actions" class="actions">
      <RouterLink class="p-button p-component" to="/how-to-play">
        Learn the game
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
        Find a match
      </RouterLink>
    </div>
    <button
      v-if="showScrollHint"
      type="button"
      class="scroll-hint"
      @click="scrollToActions"
    >
      Start playing
      <i class="pi pi-chevron-down" aria-hidden="true" />
    </button>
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

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
}

.scroll-hint {
  position: fixed;
  bottom: calc(1rem + env(safe-area-inset-bottom));
  right: 1rem; /* clear of the example's centered play button */
  z-index: 10; /* above the board's pieces */
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border: 1px solid var(--color-theme-primary);
  border-radius: 2rem;
  background-color: var(--color-background);
  color: var(--color-theme-primary);
  font: inherit;
  cursor: pointer;
}

@media (prefers-reduced-motion: no-preference) {
  .scroll-hint i {
    animation: nudge 1.5s ease-in-out infinite;
  }
}

@keyframes nudge {
  50% {
    transform: translateY(4px);
  }
}
</style>
