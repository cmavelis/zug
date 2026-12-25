import { createRouter, createWebHistory } from 'vue-router';
import HomeView from '../views/HomeView.vue';
import MatchView from '../views/MatchView.vue';
import MatchConfiguration from '@/components/MatchConfiguration.vue';
import { shouldShowWelcome } from '@/composables/useWelcome';

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
      beforeEnter: () => (shouldShowWelcome() ? { name: 'welcome' } : true),
    },
    {
      path: '/welcome',
      name: 'welcome',
      component: () => import('../views/WelcomeView.vue'),
    },
    {
      path: '/how-to-play',
      name: 'how-to-play',
      component: () => import('../views/HowToPlayView.vue'),
    },
    {
      path: '/about',
      name: 'about',
      // route level code-splitting
      // this generates a separate chunk (About.[hash].js) for this route
      // which is lazy-loaded when the route is visited.
      component: () => import('../views/AboutView.vue'),
    },
    {
      path: '/match/:matchID',
      name: 'match',
      component: MatchView,
    },
    {
      path: '/match-configure',
      name: 'match-configure',
      component: MatchConfiguration,
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/DiscordLogin.vue'),
    },
    {
      path: '/guest',
      name: 'guest-test',
      component: () => import('../views/GuestTestView.vue'),
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('../views/SettingsView.vue'),
    },
    {
      path: '/push-test',
      name: 'push-test',
      component: () => import('../views/PushTestView.vue'),
    },
    {
      path: '/practice',
      name: 'practice',
      component: () => import('../views/PracticeView.vue'),
    },
    {
      path: '/tutorial/1',
      name: 'tutorial-1',
      component: () => import('../views/TutorialOneView.vue'),
    },
    {
      path: '/tutorial/2',
      name: 'tutorial-2',
      component: () => import('../views/TutorialTwoView.vue'),
    },
  ],
});

export default router;
