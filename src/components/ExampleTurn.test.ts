// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';

import ExampleTurn from '@/components/ExampleTurn.vue';

enableAutoUnmount(afterEach);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mountExample = () => {
  const wrapper = mount(ExampleTurn);
  return {
    wrapper,
    annotation: () => wrapper.find('.annotation').text(),
    pieceCount: () => wrapper.findAll('[data-zug-piece-id]').length,
    step: () => vi.advanceTimersByTimeAsync(3500),
  };
};

it('keeps the annotations in step with the turn, then stops to be replayed', async () => {
  const { wrapper, annotation, pieceCount, step } = mountExample();
  const start = annotation();
  expect(pieceCount()).toBe(4);
  expect(wrapper.find('.playback').text()).toBe('1 / 7');

  for (let i = 0; i < 5; i++) await step();
  expect(wrapper.text()).toContain('SCORE!');
  expect(annotation()).toContain('scores!');
  expect(pieceCount()).toBe(3);

  await step();
  expect(pieceCount()).toBe(2);
  expect(annotation()).not.toBe('');

  // stays on the end until played again, from the top
  const end = annotation();
  await step();
  expect(annotation()).toBe(end);
  await wrapper.find('[aria-label="Play example"]').trigger('click');
  expect(annotation()).toBe(start);
  expect(pieceCount()).toBe(4);
  await step();
  expect(wrapper.find('.playback').text()).toBe('2 / 7');
});

it('can be paused', async () => {
  const { wrapper, annotation, step } = mountExample();
  const start = annotation();
  await wrapper.find('[aria-label="Pause example"]').trigger('click');
  await step();
  expect(annotation()).toBe(start);
});

it('waits to be played when reduced motion is preferred', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const { wrapper, annotation, step } = mountExample();
  const start = annotation();
  await step();
  expect(annotation()).toBe(start);
  await wrapper.find('[aria-label="Play example"]').trigger('click');
  await step();
  expect(annotation()).not.toBe(start);
});
