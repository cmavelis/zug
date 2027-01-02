// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, test, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import PrimeVue from 'primevue/config';

import GuestJoinForm from '@/components/GuestJoinForm.vue';
import { useUser } from '@/composables/useUser';

vi.mock('@clerk/vue', () => ({
  useAuth: () => ({ isSignedIn: ref(false) }),
}));
vi.mock('@/composables/useClerkUser', () => ({
  useClerkUser: () => ({ clerkUsername: ref(undefined) }),
}));

const existingGuest = { id: 'guest.abc123', token: 'guest-token' };
const fetchMock = vi.fn();
enableAutoUnmount(afterEach);
beforeEach(() => {
  localStorage.clear();
  useUser().guestData.value = null;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const mountForm = () =>
  mount(GuestJoinForm, {
    props: { joining: false },
    global: { plugins: [PrimeVue] },
  });
const submit = async (wrapper: ReturnType<typeof mountForm>, name: string) => {
  await wrapper.find('input').setValue(name);
  await wrapper.find('form').trigger('submit');
  await flushPromises();
};
const requests = () => fetchMock.mock.calls.map(([url]) => url);

test.each([
  ['a new visitor leaving it blank', null, ''],
  ['a guest keeping their name', existingGuest, 'abc123'],
  ['a guest clearing the field', existingGuest, ''],
])('joins without renaming: %s', async (_name, guest, input) => {
  useUser().guestData.value = guest;
  const wrapper = mountForm();
  await submit(wrapper, input);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(wrapper.emitted('join')).toHaveLength(1);
});

it('names a new visitor before joining', async () => {
  fetchMock
    .mockResolvedValueOnce(
      Response.json({ userID: 'guest.ffffff', authToken: 'new-token' }),
    )
    .mockResolvedValueOnce(Response.json({ userID: 'guest.bob' }));
  const wrapper = mountForm();
  await submit(wrapper, 'bob');

  expect(requests()).toEqual(['/api/guest/login', '/api/guest/name']);
  expect(useUser().userName.value).toBe('guest.bob');
  expect(wrapper.emitted('join')).toHaveLength(1);
});

it('shows why a name was refused, and retries as the same guest', async () => {
  fetchMock
    .mockResolvedValueOnce(
      Response.json({ userID: 'guest.ffffff', authToken: 'new-token' }),
    )
    .mockResolvedValueOnce(new Response('That name is taken', { status: 409 }))
    .mockResolvedValueOnce(Response.json({ userID: 'guest.bobby' }));
  const wrapper = mountForm();
  await submit(wrapper, 'bob');

  expect(wrapper.find('[role="alert"]').text()).toBe('That name is taken');
  expect(wrapper.find('input').element.value).toBe('bob');
  expect(wrapper.emitted('join')).toBeUndefined();

  await submit(wrapper, 'bobby');
  expect(requests()).toEqual([
    '/api/guest/login',
    '/api/guest/name',
    '/api/guest/name',
  ]);
  expect(wrapper.emitted('join')).toHaveLength(1);
});
