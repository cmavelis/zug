import { describe, expect, test } from 'vitest';
import { mount } from '@vue/test-utils';

import ScoreBar from '@/components/ScoreBar.vue';

const players = [{ name: 'alice' }, { name: 'bob' }] as const;

function pips(score: [number, number] | undefined, pointsToWin: number) {
  const wrapper = mount(ScoreBar, {
    props: {
      players: [...players],
      score: score && { 0: score[0], 1: score[1] },
      pointsToWin,
    },
  });
  const side = (cls: string) => {
    const all = wrapper.findAll(`.${cls} [data-test="pip"]`);
    return {
      total: all.length,
      filled: all.filter((pip) => pip.classes('filled')).length,
    };
  };
  return { one: side('pips-one'), two: side('pips-two'), wrapper };
}

describe('ScoreBar', () => {
  test.each([
    {
      name: 'empty pips before any score',
      score: undefined,
      pointsToWin: 4,
      one: { total: 4, filled: 0 },
      two: { total: 4, filled: 0 },
    },
    {
      name: 'fills one pip per point',
      score: [2, 1],
      pointsToWin: 4,
      one: { total: 4, filled: 2 },
      two: { total: 4, filled: 1 },
    },
    {
      name: 'follows a bot game target',
      score: [0, 3],
      pointsToWin: 7,
      one: { total: 7, filled: 0 },
      two: { total: 7, filled: 3 },
    },
    {
      name: 'adds pips for points past the target',
      score: [5, 4],
      pointsToWin: 4,
      one: { total: 5, filled: 5 },
      two: { total: 4, filled: 4 },
    },
  ] as const)('$name', ({ score, pointsToWin, one, two }) => {
    const result = pips(score && [...score], pointsToWin);
    expect(result.one).toEqual(one);
    expect(result.two).toEqual(two);
  });

  test('describes the score for screen readers', () => {
    const { wrapper } = pips([2, 1], 4);
    expect(wrapper.attributes('aria-label')).toBe(
      'Score: alice 2, bob 1. First to 4.',
    );
  });

  test('shows a tag only for players that have one', () => {
    const wrapper = mount(ScoreBar, {
      props: {
        players: [
          { name: 'guest.1a2b3c', isYou: true, tag: 'you' },
          players[1],
        ],
        pointsToWin: 4,
      },
    });
    expect(wrapper.findAll('.tag').map((tag) => tag.text())).toEqual(['you']);
    expect(wrapper.find('.player-one .tag').exists()).toBe(true);
  });

  test('shrinks and wraps pips for long games', () => {
    expect(pips([0, 0], 4).wrapper.classes()).not.toContain('compact');
    expect(pips([0, 0], 12).wrapper.classes()).toContain('compact');
  });
});
