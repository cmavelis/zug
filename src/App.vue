<script setup lang="ts">
import { RouterLink, RouterView, useRouter } from 'vue-router';
import { SignedIn, SignedOut, SignInButton, UserButton } from '@clerk/vue';
import Toast from 'primevue/toast';
import { BOARD_PIXEL_SIZE } from '@/constants';
import Logo from '@/assets/logo.svg';
import { useClerkUser } from '@/composables/useClerkUser';
import { useUser } from '@/composables/useUser';
import { usePushSubscriptionSync } from '@/composables/usePushNotifications';

const squareSize = BOARD_PIXEL_SIZE + 'px';
const root = document.querySelector(':root');
// @ts-expect-error
root.style.setProperty('--square-size', squareSize);
// initialize clerk composable
useClerkUser();
const { userName, userType } = useUser();
usePushSubscriptionSync();
const router = useRouter();
</script>

<template>
  <Toast />
  <header>
    <div class="wrapper">
      <nav>
        <RouterLink to="/"><Logo class="logo"></Logo></RouterLink>
        <RouterLink to="/how-to-play">How To Play</RouterLink>
        <RouterLink to="/about">About</RouterLink>
        <span v-if="userName">{{ userName }}</span>

        <div>
          <SignedOut>
            <span class="signed-out-actions">
              <SignInButton />
              <button
                v-if="userType === 'guest'"
                v-tooltip.bottom="'Notification settings'"
                aria-label="Notification settings"
                @click="router.push('/settings')"
              >
                <i class="pi pi-bell" />
              </button>
            </span>
          </SignedOut>
          <SignedIn>
            <UserButton>
              <UserButton.MenuItems>
                <UserButton.Link label="Notification settings" href="/settings">
                  <template #labelIcon><i class="pi pi-bell" /></template>
                </UserButton.Link>
              </UserButton.MenuItems>
            </UserButton>
          </SignedIn>
        </div>
      </nav>
    </div>
  </header>

  <RouterView />
</template>

<style>
.logo path {
  transition-property: stroke, fill;
  transition-duration: 0.5s;
  stroke: black !important;
  fill: var(--color-theme-primary) !important;
}
.logo:hover path {
  stroke: #cbd5e1 !important;
  fill: var(--tekhelet) !important;
}
</style>

<style scoped>
header {
  line-height: 1.5;
}

.logo {
  transition-property: background-color;
  transition-duration: 0.5s;
  padding: 4px;
  border-radius: 4px;
  display: block;
  background-color: var(--color-theme-primary);
  width: 36px;
  height: 36px;
}

.logo:hover {
  background-color: var(--tekhelet);
}

nav {
  display: flex;
  flex-direction: row;
  justify-content: center;
  align-items: center;
  width: 100%;
  font-size: 12px;
  text-align: center;
  margin-bottom: 1rem;
}

nav > * {
  display: inline-block;
  padding: 0 1rem;
  border-left: 1px solid var(--color-border);
}

nav > *:first-child {
  border: 0;
}

.signed-out-actions {
  display: inline-flex;
  gap: 4px;
}

a {
  color: var(--color-theme-primary);
  transition: 0.4s;
}

@media (hover: hover) {
  a:hover:not(:first-child) {
    background-color: var(--link-hover-color);
  }
}
</style>
