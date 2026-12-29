// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { shallowRef } from 'vue';

const user = shallowRef<any>(null);
vi.mock('@clerk/vue', () => ({
  useUser: () => ({ user }),
  useAuth: vi.fn(),
  useClerk: vi.fn(),
}));

enableAutoUnmount(afterEach);

const makeUser = (unsafeMetadata: Record<string, unknown> = {}) => ({
  id: 'user_1',
  unsafeMetadata,
  update: vi.fn(async () => {}),
});

// the dismissed state is read on import, so load a fresh copy as a page would
const loadPage = async () => {
  vi.resetModules();
  const welcome = await import('./useWelcome');
  mount({
    setup: () => welcome.useWelcomeSync(),
    template: '<div />',
  });
  await flushPromises();
  return welcome;
};

beforeEach(() => {
  localStorage.clear();
  user.value = null;
});

describe('signed out', () => {
  it('shows the welcome page until dismissed on this device', async () => {
    const first = await loadPage();
    expect(first.shouldShowWelcome()).toBe(true);
    first.dismissWelcome();
    expect(first.shouldShowWelcome()).toBe(false);
    expect((await loadPage()).shouldShowWelcome()).toBe(false);
  });

  it('opens the lobby for this visit only', async () => {
    const first = await loadPage();
    first.openLobbyForVisit();
    expect(first.shouldShowWelcome()).toBe(false);
    expect((await loadPage()).shouldShowWelcome()).toBe(true);
  });

  it('is dismissed by taking a seat in a match', async () => {
    const { shouldShowWelcome } = await loadPage();
    const { setMatchData } = await import('./useMatch');
    setMatchData('match-1', { token: 't', playerID: 0 });
    expect(shouldShowWelcome()).toBe(false);
  });

  it('skips returning guests', async () => {
    localStorage.setItem(
      'zug-guest-user',
      JSON.stringify({ id: 'guest.abc123', token: 't' }),
    );
    expect((await loadPage()).shouldShowWelcome()).toBe(false);
  });
});

describe('signed in', () => {
  it('saves a dismissal to the account, keeping other metadata', async () => {
    const account = makeUser({ other: 1 });
    user.value = account;
    const { dismissWelcome } = await loadPage();
    expect(account.update).not.toHaveBeenCalled();

    dismissWelcome();
    await flushPromises();
    expect(account.update).toHaveBeenCalledExactlyOnceWith({
      unsafeMetadata: { other: 1, welcomeDismissed: true },
    });
  });

  it('saves an earlier dismissal once the user signs in', async () => {
    const { dismissWelcome } = await loadPage();
    dismissWelcome();
    const account = makeUser();
    user.value = account;
    await flushPromises();
    expect(account.update).toHaveBeenCalledOnce();
  });

  it('applies the account flag to a new device', async () => {
    const account = makeUser({ welcomeDismissed: true });
    user.value = account;
    expect((await loadPage()).shouldShowWelcome()).toBe(false);
    expect(account.update).not.toHaveBeenCalled();
  });
});
