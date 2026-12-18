import { ref, watch } from 'vue';

// Per device, so it works without an account. Off unless turned on.
const STORAGE_KEY = 'zug-turn-sound';

const readSetting = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
};

// shared, so a change on the Settings page reaches open match views
const soundEnabled = ref(readSetting());
watch(soundEnabled, (enabled) => {
  try {
    if (enabled) localStorage.setItem(STORAGE_KEY, 'on');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage blocked: the setting lasts until the page closes
  }
});

// keep other tabs in step
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) soundEnabled.value = readSetting();
  });
}

export const useTurnSound = () => ({ soundEnabled });
