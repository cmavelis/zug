import { computed, ref, watch } from 'vue';

// Per device, so it works without an account, like the turn sound.
// exported for the e2e tests, which replay at the fast speed
export const REPLAY_SPEED_STORAGE_KEY = 'zug-replay-speed';
const STORAGE_KEY = REPLAY_SPEED_STORAGE_KEY;

/** milliseconds between the steps of a turn's replay */
export const REPLAY_SPEEDS = {
  slow: 2000,
  normal: 1300,
  fast: 600,
} as const;
export type ReplaySpeed = keyof typeof REPLAY_SPEEDS;
export const DEFAULT_REPLAY_SPEED: ReplaySpeed = 'slow';
export const REPLAY_SPEED_OPTIONS: { value: ReplaySpeed; label: string }[] = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
];

const isReplaySpeed = (value: unknown): value is ReplaySpeed =>
  typeof value === 'string' && value in REPLAY_SPEEDS;

const readSetting = (): ReplaySpeed => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isReplaySpeed(stored) ? stored : DEFAULT_REPLAY_SPEED;
  } catch {
    return DEFAULT_REPLAY_SPEED;
  }
};

// shared, so a change on the Settings page reaches open match views
const replaySpeed = ref<ReplaySpeed>(readSetting());
watch(replaySpeed, (speed) => {
  try {
    if (speed === DEFAULT_REPLAY_SPEED) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, speed);
  } catch {
    // storage blocked: the setting lasts until the page closes
  }
});

// keep other tabs in step
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) replaySpeed.value = readSetting();
  });
}

const stepDelayMs = computed(() => REPLAY_SPEEDS[replaySpeed.value]);

export const useReplaySpeed = () => ({ replaySpeed, stepDelayMs });
