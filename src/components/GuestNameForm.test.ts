// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';

import GuestNameForm from '@/components/GuestNameForm.vue';
import { getGuestData, useUser } from '@/composables/useUser';

vi.mock('@clerk/vue', () => ({
  useAuth: () => ({ isSignedIn: ref(false) }),
}));
vi.mock('@/composables/useClerkUser', () => ({
  useClerkUser: () => ({ clerkUsername: ref(undefined) }),
}));
vi.mock('@/composables/useToast', () => ({
  useToast: () => ({ add: vi.fn() }),
}));

const fetchMock = vi.fn();
enableAutoUnmount(afterEach);
beforeEach(() => {
  const guest = { id: 'guest.abc123', token: 'guest-token' };
  localStorage.setItem('zug-guest-user', JSON.stringify(guest));
  useUser().guestData.value = guest;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const submit = async (name: string) => {
  const wrapper = mount(GuestNameForm);
  await wrapper.find('input').setValue(name);
  await wrapper.find('form').trigger('submit');
  await flushPromises();
  return wrapper;
};

it('starts with the current name, without the prefix', () => {
  const input = mount(GuestNameForm).find('input').element;
  expect(input.value).toBe('abc123');
});

it('saves the name the server settles on and keeps the token', async () => {
  fetchMock.mockResolvedValue(Response.json({ userID: 'guest.bob' }));
  const wrapper = await submit('Bob');

  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('/api/guest/name');
  expect(init.headers.Authorization).toBe('Bearer guest-token');
  expect(JSON.parse(init.body)).toEqual({ name: 'Bob' });
  expect(useUser().userName.value).toBe('guest.bob');
  expect(getGuestData()).toEqual({ id: 'guest.bob', token: 'guest-token' });
  expect(wrapper.find('input').element.value).toBe('bob');
});

it("shows the server's reason and keeps the old name", async () => {
  fetchMock.mockResolvedValue(
    new Response('That name is taken', { status: 409 }),
  );
  const wrapper = await submit('bob');

  expect(wrapper.find('[role="alert"]').text()).toBe('That name is taken');
  expect(wrapper.find('input').element.value).toBe('bob');
  expect(getGuestData()?.id).toBe('guest.abc123');
});
