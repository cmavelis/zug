<script setup lang="ts">
import {
  GUEST_NAME_MAX_LENGTH,
  GUEST_NAME_MIN_LENGTH,
  GUEST_NAME_PREFIX,
} from '@/utils/guestName';

/** The part of a guest's name after "guest.", which is shown before it. */
defineProps<{ modelValue: string; invalid?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
</script>

<template>
  <label>
    {{ GUEST_NAME_PREFIX }}
    <input
      :value="modelValue"
      aria-label="Display name"
      :aria-invalid="invalid"
      :minlength="GUEST_NAME_MIN_LENGTH"
      :maxlength="GUEST_NAME_MAX_LENGTH"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      @input="
        emit('update:modelValue', ($event.target as HTMLInputElement).value)
      "
    />
  </label>
</template>

<style scoped>
label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

input {
  width: 12rem;
  min-width: 0;
  padding: 8px;
  /* iOS zooms in on inputs with smaller text */
  font-size: 16px;
}
</style>
