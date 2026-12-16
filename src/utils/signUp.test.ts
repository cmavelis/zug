import { describe, expect, it } from 'vitest';

import { safeReturnPath, signUpRedirectUrl } from './signUp';

describe('signUpRedirectUrl', () => {
  it.each([
    ['/match/abc?x=1', '/settings?welcome=1&next=%2Fmatch%2Fabc%3Fx%3D1'],
    ['/', '/settings?welcome=1&next=%2F'],
    ['/settings', '/settings?welcome=1'],
    ['https://evil.test', '/settings?welcome=1'],
    [undefined, '/settings?welcome=1'],
  ])('sends a sign-up from %s to %s', (returnTo, expected) => {
    expect(signUpRedirectUrl(returnTo)).toBe(expected);
  });
});

describe('safeReturnPath', () => {
  it.each([
    ['/match/abc', '/match/abc'],
    ['//evil.test', null],
    ['/\\evil.test', null],
    ['https://evil.test', null],
    [['/a', '/b'], null],
    [undefined, null],
  ])('accepts %j as %j', (value, expected) => {
    expect(safeReturnPath(value)).toBe(expected);
  });
});
