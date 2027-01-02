<script setup lang="ts">
import { ref, watch } from 'vue';

import GuestNameInput from '@/components/GuestNameInput.vue';
import { useToast } from '@/composables/useToast';
import { useUser } from '@/composables/useUser';
import { GUEST_NAME_PREFIX } from '@/utils/guestName';

const { userName, renameGuest } = useUser();
const toast = useToast(5000);

const name = ref('');
const error = ref('');
const isBusy = ref(false);

watch(
  userName,
  (current) => {
    name.value = current?.slice(GUEST_NAME_PREFIX.length) ?? '';
  },
  { immediate: true },
);

const save = async () => {
  isBusy.value = true;
  error.value = '';
  try {
    await renameGuest(name.value);
    toast.add({
      severity: 'success',
      summary: `You're now ${userName.value}`,
    });
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    isBusy.value = false;
  }
};
</script>

<template>
  <section class="guest-name">
    <h2>Display name</h2>
    <form @submit.prevent="save">
      <GuestNameInput v-model="name" :invalid="Boolean(error)" />
      <button :disabled="isBusy">Save</button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p class="help">
      Other players see this name, including in matches you've already joined.
    </p>
  </section>
</template>

<style scoped>
section {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid var(--color-border);
}

h2 {
  font-size: 1.2rem;
  margin-bottom: 0.5rem;
}

form {
  display: flex;
  align-items: center;
  gap: 4px;
}

button {
  margin-left: 8px;
  padding: 10px 14px;
  font-size: 15px;
}

.error {
  margin-top: 0.5rem;
  font-size: 14px;
  color: var(--p-red-500, #c0392b);
}

.help {
  margin-top: 0.5rem;
  font-size: 14px;
  opacity: 0.8;
}
</style>
