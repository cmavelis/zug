import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  startTitleNotification,
  stopTitleNotification,
} from '@/utils/titleAnimation';

const originalTitle = import.meta.env.VITE_APP_TITLE || 'zug';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  stopTitleNotification();
  vi.useRealTimers();
});

/** every title shown over the next 10 seconds */
const titlesShown = () => {
  const titles = new Set<string>();
  for (let i = 0; i < 40; i++) {
    vi.advanceTimersByTime(250);
    titles.add(document.title);
  }
  return [...titles].sort();
};

it('alternates between the two titles', () => {
  startTitleNotification('Your turn!');
  expect(titlesShown()).toEqual(['Your turn!', originalTitle].sort());
});

it.each([0, 500, 1250, 2500, 4000])(
  'stays stopped when stopped after %i ms',
  (ms) => {
    startTitleNotification('Your turn!');
    vi.advanceTimersByTime(ms);
    stopTitleNotification();
    expect(document.title).toBe(originalTitle);
    expect(titlesShown()).toEqual([originalTitle]);
  },
);

it('one stop ends it, however many times it was started', () => {
  startTitleNotification('Your turn!');
  vi.advanceTimersByTime(3000);
  startTitleNotification('Your turn!');
  vi.advanceTimersByTime(3000);
  stopTitleNotification();
  expect(titlesShown()).toEqual([originalTitle]);
});
