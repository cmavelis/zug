// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { reactive, ref } from 'vue';

import SettingsView from '@/views/SettingsView.vue';
import type { UserType } from '@/composables/useUser';

const userType = ref<UserType>('clerk');
const toastAdd = vi.fn();
const route = reactive({ query: {} as Record<string, string> });

vi.mock('vue-router', () => ({ useRoute: () => route }));
vi.mock('@clerk/vue', () => ({
  SignInButton: { template: '<button>Sign in</button>' },
  useAuth: () => ({ isLoaded: ref(true) }),
}));
vi.mock('@/composables/useUser', () => ({
  useUser: () => ({ userType }),
}));
vi.mock('@/composables/useClerkUser', () => ({
  useClerkUser: () => ({ getClerkToken: async () => 'clerk-token' }),
}));
vi.mock('@/composables/useToast', () => ({
  useToast: () => ({ add: toastAdd }),
}));
vi.mock('@/composables/usePushNotifications', () => ({
  usePushNotifications: () => ({
    isSupported: true,
    isIos: false,
    isAndroid: false,
    isBrave: false,
    isStandalone: false,
    needsInstall: ref(false),
    refreshState: vi.fn(),
    permission: ref('default'),
    isSubscribed: ref(false),
    isBusy: ref(false),
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
  }),
}));

const preferences = (overrides = {}) => ({
  available: true,
  digestEnabled: false,
  email: 'ana@example.com',
  ...overrides,
});

const fetchMock =
  vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const respondWith = (...bodies: object[]) => {
  for (const body of bodies) {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body)));
  }
};

const mountSettings = async () => {
  const wrapper = mount(SettingsView, {
    global: {
      stubs: {
        RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
      },
    },
  });
  await flushPromises();
  return wrapper;
};

const emailSection = (wrapper: Awaited<ReturnType<typeof mountSettings>>) =>
  wrapper.findAll('section').find((s) => s.text().includes('Daily email'));

beforeEach(() => {
  userType.value = 'clerk';
  route.query = {};
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  toastAdd.mockReset();
  vi.unstubAllGlobals();
});

describe('daily email settings', () => {
  it('turns the digest on for a user with a verified email', async () => {
    respondWith(preferences(), preferences({ digestEnabled: true }));
    const wrapper = await mountSettings();
    const section = emailSection(wrapper);
    expect(section?.text()).toContain('ana@example.com');

    await section?.find('button').trigger('click');
    await flushPromises();

    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toMatch(/\/api\/email\/preferences$/);
    expect(init?.method).toBe('PUT');
    expect(init?.headers).toMatchObject({ authorization: 'clerk-token' });
    expect(JSON.parse(init?.body as string)).toEqual({ digestEnabled: true });
    expect(emailSection(wrapper)?.find('button').text()).toBe('Turn off');
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ summary: 'Daily email on' }),
    );
  });

  it('asks for a verified email instead of offering the button', async () => {
    respondWith(preferences({ email: null }));
    const section = emailSection(await mountSettings());
    expect(section?.text()).toContain('Add a verified email address');
    expect(section?.find('button').exists()).toBe(false);
  });

  it('shows an error and keeps the setting when saving fails', async () => {
    respondWith(preferences());
    fetchMock.mockResolvedValueOnce(new Response('', { status: 500 }));
    const wrapper = await mountSettings();

    await emailSection(wrapper)?.find('button').trigger('click');
    await flushPromises();

    expect(emailSection(wrapper)?.find('button').text()).toBe('Turn on');
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error' }),
    );
  });

  const testButton = (wrapper: Awaited<ReturnType<typeof mountSettings>>) =>
    emailSection(wrapper)
      ?.findAll('button')
      .find((b) => b.text().includes('test email'));

  it('sends a test email', async () => {
    respondWith(preferences(), { to: 'ana@example.com', sample: true });
    const wrapper = await mountSettings();

    await testButton(wrapper)?.trigger('click');
    await flushPromises();

    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toMatch(/\/api\/email\/test$/);
    expect(init?.method).toBe('POST');
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: 'Test email sent to ana@example.com',
        detail: expect.stringContaining('sample matches'),
      }),
    );
  });

  it("shows the server's reason when a test email is refused", async () => {
    respondWith(preferences());
    fetchMock.mockResolvedValueOnce(
      new Response('Wait a minute before sending another test email', {
        status: 429,
      }),
    );
    const wrapper = await mountSettings();

    await testButton(wrapper)?.trigger('click');
    await flushPromises();

    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        detail: 'Wait a minute before sending another test email',
      }),
    );
  });

  it('is hidden when the server has email turned off', async () => {
    respondWith(preferences({ available: false }));
    expect(emailSection(await mountSettings())).toBeUndefined();
  });

  it('is not offered to guests', async () => {
    userType.value = 'guest';
    const wrapper = await mountSettings();
    expect(emailSection(wrapper)).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('welcome after sign-up', () => {
  const continueLink = (wrapper: Awaited<ReturnType<typeof mountSettings>>) =>
    wrapper.findAll('a').find((a) => a.text().includes('Continue'));

  it('welcomes a new account and continues to where they signed up', async () => {
    route.query = { welcome: '1', next: '/match/abc' };
    respondWith(preferences());
    const wrapper = await mountSettings();
    expect(wrapper.text()).toContain('Welcome to zug!');
    expect(emailSection(wrapper)?.find('button').text()).toBe('Turn on');
    expect(continueLink(wrapper)?.attributes('href')).toBe('/match/abc');
  });

  it('continues home instead of to another site', async () => {
    route.query = { welcome: '1', next: '//evil.test' };
    respondWith(preferences());
    expect(continueLink(await mountSettings())?.attributes('href')).toBe('/');
  });

  it('is not shown on a normal visit', async () => {
    respondWith(preferences());
    const wrapper = await mountSettings();
    expect(wrapper.text()).not.toContain('Welcome to zug!');
    expect(continueLink(wrapper)).toBeUndefined();
  });
});
