// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import {
  IDLE_AFTER_MS,
  useMatchVisibility,
} from '@/composables/useMatchVisibility';

const MATCH = 'match-1';
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
  () => Promise.resolve(new Response(null)),
);
let visibility: DocumentVisibilityState = 'visible';

// the `visible` flag of every report sent so far
const reports = () =>
  fetchMock.mock.calls.map(
    ([, init]) => JSON.parse(init.body as string).visible,
  );

let mounted: VueWrapper[] = [];

const mountWithSeat = (seat: number | null = 0) => {
  const wrapper = mount(
    defineComponent({
      setup() {
        useMatchVisibility(MATCH, ref(seat));
        return () => h('div');
      },
    }),
  );
  mounted.push(wrapper);
  return wrapper;
};

const setVisibility = (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  });
  visibility = 'visible';
  localStorage.setItem(MATCH, JSON.stringify({ token: 'creds', playerID: 0 }));
});

afterEach(() => {
  // unmounting removes listeners; skip ones a test already unmounted
  for (const wrapper of mounted) {
    if (!wrapper.vm.$.isUnmounted) wrapper.unmount();
  }
  mounted = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockClear();
  localStorage.clear();
});

describe('useMatchVisibility', () => {
  test('reports watching when mounted', () => {
    mountWithSeat();
    expect(reports()).toEqual([true]);
  });

  test.each([
    ['no seat', null, true],
    ['no credentials', 0, false],
  ])('sends nothing with %s', (_name, seat, hasCredentials) => {
    if (!hasCredentials) localStorage.clear();
    mountWithSeat(seat);
    expect(reports()).toEqual([]);
  });

  test('reports not watching when the tab is hidden, and watching on return', () => {
    mountWithSeat();
    setVisibility('hidden');
    setVisibility('visible');
    expect(reports()).toEqual([true, false, true]);
  });

  test('reports not watching after going idle, and watching on input', () => {
    mountWithSeat();
    vi.advanceTimersByTime(IDLE_AFTER_MS + 30_000);
    window.dispatchEvent(new Event('pointermove'));
    expect(reports()).toEqual([true, false, true]);
  });

  test('input keeps a visible tab from going idle', () => {
    mountWithSeat();
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(IDLE_AFTER_MS / 2);
      window.dispatchEvent(new Event('keydown'));
    }
    expect(reports()).toEqual([true]);
  });

  test('reports not watching when the page is reloaded or closed', () => {
    mountWithSeat();
    window.dispatchEvent(new Event('pagehide'));
    expect(reports()).toEqual([true, false]);
  });

  test('reports again when restored from the back/forward cache', () => {
    mountWithSeat();
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    );
    expect(reports()).toEqual([true, false, true]);
  });

  test('reports not watching when leaving the match page', () => {
    const wrapper = mountWithSeat();
    wrapper.unmount();
    expect(reports()).toEqual([true, false]);
  });
});
