<script setup lang="ts">
import { ref } from 'vue';
import Button from 'primevue/button';

import GuestNameInput from '@/components/GuestNameInput.vue';
import { useUser } from '@/composables/useUser';
import { GUEST_NAME_PREFIX } from '@/utils/guestName';

/** Join a match as a guest, optionally choosing a display name first. */
defineProps<{ joining: boolean }>();
const emit = defineEmits<{ join: [] }>();

const { guestData, renameGuest } = useUser();

const currentName = () =>
  guestData.value?.id.slice(GUEST_NAME_PREFIX.length) ?? '';
// not kept in sync: if the first choice is refused, the new guest has a random
// name by then, which shouldn't replace what was typed
const name = ref(currentName());
const error = ref('');
const isBusy = ref(false);

const submit = async () => {
  const chosen = name.value.trim();
  error.value = '';
  // left blank: keep the current name, or get a random one on joining
  if (chosen && chosen !== currentName()) {
    isBusy.value = true;
    try {
      await renameGuest(chosen);
    } catch (e) {
      error.value = (e as Error).message;
      return;
    } finally {
      isBusy.value = false;
    }
  }
  emit('join');
};
</script>

<template>
  <form @submit.prevent="submit">
    <GuestNameInput v-model="name" :invalid="Boolean(error)" />
    <Button type="submit" label="Join as guest" :disabled="isBusy || joining" />
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-else class="help">
      {{
        guestData
          ? 'Other players see this name.'
          : 'Pick a name, or leave it blank for a random one.'
      }}
    </p>
  </form>
</template>

<style scoped>
form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-bottom: 8px;
}

p {
  flex-basis: 100%;
  text-align: center;
  font-size: 14px;
}

.error {
  color: var(--p-red-500, #c0392b);
}

.help {
  opacity: 0.8;
}
</style>
