import { beforeEach, describe, expect, test } from 'vitest';
import { forgetMatch, isSeatVisible, reportVisibility } from './presence';

const MATCH = 'match-1';

describe('isSeatVisible', () => {
  beforeEach(() => forgetMatch(MATCH));

  test('treats a seat with no reports as visible', () => {
    expect(isSeatVisible(MATCH, 0)).toBe(true);
  });

  test.each([
    ['one visible tab', [['a', true]], true],
    ['one hidden tab', [['a', false]], false],
    [
      'one hidden and one visible tab',
      [
        ['a', false],
        ['b', true],
      ],
      true,
    ],
    [
      'every tab hidden',
      [
        ['a', false],
        ['b', false],
      ],
      false,
    ],
    [
      'a tab that was hidden, then shown',
      [
        ['a', false],
        ['a', true],
      ],
      true,
    ],
    [
      'a tab that was shown, then hidden',
      [
        ['a', true],
        ['a', false],
      ],
      false,
    ],
  ] as const)('%s', (_name, reports, expected) => {
    for (const [tab, visible] of reports) {
      reportVisibility(MATCH, 0, tab, visible);
    }
    expect(isSeatVisible(MATCH, 0)).toBe(expected);
  });

  test('keeps seats separate', () => {
    reportVisibility(MATCH, 0, 'a', false);
    expect(isSeatVisible(MATCH, 0)).toBe(false);
    expect(isSeatVisible(MATCH, 1)).toBe(true);
    expect(isSeatVisible('match-2', 0)).toBe(true);
  });

  test('forgetMatch clears every seat in the match', () => {
    reportVisibility(MATCH, 0, 'a', false);
    reportVisibility(MATCH, 1, 'b', false);
    forgetMatch(MATCH);
    expect(isSeatVisible(MATCH, 0)).toBe(true);
    expect(isSeatVisible(MATCH, 1)).toBe(true);
  });
});
