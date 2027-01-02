import { describe, expect, test } from 'vitest';
import { generateGuestUsername, parseGuestName } from './guestUser';

describe('parseGuestName', () => {
  test.each([
    ['bob', 'guest.bob'],
    ['  Bob ', 'guest.bob'],
    ['night-rider_7', 'guest.night-rider_7'],
    ['a'.repeat(16), `guest.${'a'.repeat(16)}`],
    // innocent words containing rude ones
    ['scunthorpe', 'guest.scunthorpe'],
    ['bass-hits', 'guest.bass-hits'],
  ])('accepts %j', (input, name) => {
    expect(parseGuestName(input)).toEqual({ name });
  });

  test.each([
    ['nothing', undefined],
    ['a non-string', { length: 5 }],
    ['one character', 'a'],
    ['too many characters', 'a'.repeat(17)],
    ['a dot', 'bob.smith'],
    ['a space', 'bob smith'],
    ['markup', '<b>bob</b>'],
    ['lookalike letters', 'bоb'], // Cyrillic о
    ['only separators', '---'],
    ['a trailing separator', 'bob-'],
  ])('rejects %s', (_name, input) => {
    expect(parseGuestName(input)).toHaveProperty('error');
  });

  test.each(['fuck', 'FUCK', 'fuuuck', 'sh1t', 'f_u_c_k', 'xfuckx', 'hitler'])(
    'rejects profanity: %s',
    (input) => {
      expect(parseGuestName(input)).toEqual({
        error: 'Please choose a different name',
      });
    },
  );
});

test('generated names start with the guest prefix', () => {
  expect(generateGuestUsername()).toMatch(/^guest\.[0-9a-f]{6}$/);
});
