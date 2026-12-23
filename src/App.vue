<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, RouterView, useRouter } from 'vue-router';
import { SignedIn, SignedOut, UserButton, useClerk } from '@clerk/vue';
import Toast from 'primevue/toast';
import Menu from 'primevue/menu';
import type { MenuItem } from 'primevue/menuitem';
import { BOARD_PIXEL_SIZE } from '@/constants';
import Logo from '@/assets/logo.svg';
import { useClerkUser } from '@/composables/useClerkUser';
import { useUser } from '@/composables/useUser';
import { usePushSubscriptionSync } from '@/composables/usePushNotifications';
import { useWelcomeSync } from '@/composables/useWelcome';
import { signUpRedirectUrl } from '@/utils/signUp';

const squareSize = BOARD_PIXEL_SIZE + 'px';
const root = document.querySelector(':root');
// @ts-expect-error
root.style.setProperty('--square-size', squareSize);
// initialize clerk composable
useClerkUser();
const { userName, userType } = useUser();
usePushSubscriptionSync();
useWelcomeSync();
const router = useRouter();
const clerk = useClerk();

const accountMenu = ref<InstanceType<typeof Menu>>();
const accountMenuItems = computed<MenuItem[]>(() => [
  {
    label: 'Sign in',
    icon: 'pi pi-sign-in',
    command: () =>
      clerk.value?.openSignIn({
        signUpForceRedirectUrl: signUpRedirectUrl(
          router.currentRoute.value.fullPath,
        ),
      }),
  },
  {
    label: 'Notification settings',
    icon: 'pi pi-bell',
    // push subscriptions need an identity, so only guests can use settings
    visible: userType.value === 'guest',
    command: () => router.push('/settings'),
  },
]);
const toggleAccountMenu = (event: Event) => accountMenu.value?.toggle(event);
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
            <button
              class="account-button"
              aria-label="Account"
              aria-haspopup="true"
              aria-controls="account-menu"
              @click="toggleAccountMenu"
            >
              <i class="pi pi-user" />
            </button>
            <Menu
              id="account-menu"
              ref="accountMenu"
              :model="accountMenuItems"
              :popup="true"
            />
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

.account-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 50%;
  cursor: pointer;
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
