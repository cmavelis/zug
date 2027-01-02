// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  enableAutoUnmount,
  flushPromises,
  mount,
  type VueWrapper,
} from '@vue/test-utils';
import { reactive, ref } from 'vue';

import SettingsView from '@/views/SettingsView.vue';
import type { UserType } from '@/composables/useUser';
import { useTurnSound } from '@/composables/useTurnSound';
import {
  DEFAULT_REPLAY_SPEED,
  REPLAY_SPEED_OPTIONS,
  useReplaySpeed,
} from '@/composables/useReplaySpeed';
import type { NotificationPreferences } from '@/composables/useNotificationPreferences';

const userType = ref<UserType>('clerk');
const toastAdd = vi.fn();
const openUserProfile = vi.fn();
const subscribe = vi.fn();
const isSubscribed = ref(false);
const route = reactive({ query: {} as Record<string, string> });

vi.mock('vue-router', () => ({ useRoute: () => route }));
vi.mock('@clerk/vue', () => ({
  SignInButton: { template: '<button>Sign in</button>' },
  useAuth: () => ({ isLoaded: ref(true) }),
  useClerk: () => ref({ openUserProfile }),
}));
vi.mock('@/composables/useUser', () => ({
  useUser: () => ({ userType, userName: ref('ana'), renameGuest: vi.fn() }),
}));
vi.mock('@/composables/useToast', () => ({
  useToast: () => ({ add: toastAdd }),
}));
vi.mock('@/utils/notificationSound', () => ({
  getNotificationSound: async () => '/zug-zug.mp3',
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
    isSubscribed,
    isBusy: ref(false),
    subscribe,
    unsubscribe: vi.fn(),
    getAuthHeader: async () => 'auth-token',
  }),
}));

type Overrides = Partial<Omit<NotificationPreferences, 'channels'>> & {
  channels?: {
    [K in keyof NotificationPreferences['channels']]?: Partial<
      NotificationPreferences['channels'][K]
    >;
  };
};
const preferences = ({
  channels = {},
  ...rest
}: Overrides = {}): NotificationPreferences => ({
  account: true,
  turn: 'app',
  digest: 'off',
  ...rest,
  channels: {
    app: { available: true, devices: 1, ...channels.app },
    discord: {
      available: true,
      linked: true,
      inServer: true,
      inviteUrl: 'https://discord.gg/zug',
      ...channels.discord,
    },
    email: {
      available: true,
      address: 'ana@example.com',
      ...channels.email,
    },
  },
});

const fetchMock =
  vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const respondWith = (...bodies: object[]) => {
  for (const body of bodies) {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body)));
  }
};
const refuseWith = (message: string, status = 400) =>
  fetchMock.mockResolvedValueOnce(new Response(message, { status }));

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

const radio = (wrapper: VueWrapper, label: string) =>
  wrapper.find(`input[aria-label="${label}"]`);
const isChecked = (wrapper: VueWrapper, label: string) =>
  (radio(wrapper, label).element as HTMLInputElement).checked;
const channelSection = (wrapper: VueWrapper, channel: string) =>
  wrapper.find(`[data-channel="${channel}"]`);
const pick = async (wrapper: VueWrapper, label: string) => {
  await radio(wrapper, label).setValue(true);
  await flushPromises();
};
const lastRequest = () => {
  const [url, init] = fetchMock.mock.calls.at(-1)!;
  return { url, method: init?.method, body: JSON.parse(String(init?.body)) };
};

enableAutoUnmount(afterEach);

const playSound = vi.fn(async () => {});
class FakeAudio {
  volume = 1;
  constructor(public src: string) {}
  play = playSound;
}

beforeEach(() => {
  useTurnSound().soundEnabled.value = false;
  useReplaySpeed().replaySpeed.value = DEFAULT_REPLAY_SPEED;
  localStorage.clear();
  vi.stubGlobal('Audio', FakeAudio);
  userType.value = 'clerk';
  isSubscribed.value = true;
  route.query = {};
  subscribe.mockResolvedValue(undefined);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  toastAdd.mockReset();
  openUserProfile.mockReset();
  subscribe.mockReset();
  playSound.mockClear();
  vi.unstubAllGlobals();
});

describe('notification table', () => {
  it('shows the current choice for each kind of notification', async () => {
    respondWith(preferences({ turn: 'discord', digest: 'email' }));
    const wrapper = await mountSettings();

    expect(fetchMock.mock.calls[0][0]).toMatch(
      /\/api\/notifications\/preferences$/,
    );
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
      authorization: 'auth-token',
    });
    expect(isChecked(wrapper, 'Every turn: Discord')).toBe(true);
    expect(isChecked(wrapper, 'Daily digest: Email')).toBe(true);
  });

  it('does not offer email for every turn', async () => {
    respondWith(preferences());
    const wrapper = await mountSettings();
    expect(radio(wrapper, 'Every turn: Email').exists()).toBe(false);
    expect(radio(wrapper, 'Daily digest: Email').exists()).toBe(true);
  });

  it.each([
    ['app', 'App'],
    ['discord', 'Discord'],
    ['email', 'Email'],
  ] as const)(
    'has no %s column when the server has it turned off',
    async (channel, label) => {
      respondWith(
        preferences({ channels: { [channel]: { available: false } } }),
      );
      const wrapper = await mountSettings();
      expect(radio(wrapper, `Daily digest: ${label}`).exists()).toBe(false);
      expect(channelSection(wrapper, channel).exists()).toBe(false);
    },
  );

  it.each([
    ['Every turn: Discord', { turn: 'discord' }, 'Every turn: Discord'],
    ['Daily digest: Email', { digest: 'email' }, 'Daily digest: Email'],
    ['Every turn: Off', { turn: 'off' }, 'Every turn: off'],
  ] as const)('saves %s', async (label, body, summary) => {
    respondWith(preferences(), preferences(body));
    const wrapper = await mountSettings();

    await pick(wrapper, label);

    expect(lastRequest()).toMatchObject({ method: 'PUT', body });
    expect(isChecked(wrapper, label)).toBe(true);
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ summary }));
  });

  it('turns on app notifications for this device when choosing App', async () => {
    isSubscribed.value = false;
    respondWith(
      preferences({ turn: 'discord', channels: { app: { devices: 0 } } }),
      preferences({ turn: 'app' }),
    );
    const wrapper = await mountSettings();

    await pick(wrapper, 'Every turn: App');

    expect(subscribe).toHaveBeenCalled();
    expect(lastRequest().body).toEqual({ turn: 'app' });
  });

  it('keeps the old choice and explains when saving is refused', async () => {
    respondWith(preferences({ turn: 'app' }));
    refuseWith('Join the zug Discord server first');
    const wrapper = await mountSettings();

    await pick(wrapper, 'Every turn: Discord');

    expect(isChecked(wrapper, 'Every turn: App')).toBe(true);
    expect(isChecked(wrapper, 'Every turn: Discord')).toBe(false);
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        detail: 'Join the zug Discord server first',
      }),
    );
  });

  it('keeps the old choice when this device cannot turn on notifications', async () => {
    isSubscribed.value = false;
    subscribe.mockRejectedValue(
      new Error('Notification permission was not granted'),
    );
    respondWith(preferences({ turn: 'discord' }));
    const wrapper = await mountSettings();

    await pick(wrapper, 'Every turn: App');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(isChecked(wrapper, 'Every turn: Discord')).toBe(true);
  });

  it('warns when app notifications have no device to go to', async () => {
    isSubscribed.value = false;
    respondWith(
      preferences({ turn: 'app', channels: { app: { devices: 0 } } }),
    );
    const wrapper = await mountSettings();
    expect(channelSection(wrapper, 'app').text()).toContain(
      'No device has app notifications on',
    );
  });

  it('offers to try again when preferences fail to load', async () => {
    refuseWith('', 500);
    respondWith(preferences());
    const wrapper = await mountSettings();
    expect(wrapper.text()).toContain('Could not load');

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Try again')
      ?.trigger('click');
    await flushPromises();

    expect(radio(wrapper, 'Every turn: App').exists()).toBe(true);
  });
});

describe('Discord requirements', () => {
  it('asks to connect Discord before it can be chosen', async () => {
    respondWith(preferences({ channels: { discord: { linked: false } } }));
    const wrapper = await mountSettings();
    expect(radio(wrapper, 'Every turn: Discord').attributes()).toHaveProperty(
      'disabled',
    );

    const section = channelSection(wrapper, 'discord');
    await section
      .findAll('button')
      .find((b) => b.text().includes('Connect Discord'))
      ?.trigger('click');
    expect(openUserProfile).toHaveBeenCalled();
  });

  it('asks to join the server, then checks again', async () => {
    respondWith(
      preferences({ channels: { discord: { inServer: false } } }),
      preferences(),
    );
    const wrapper = await mountSettings();
    const section = channelSection(wrapper, 'discord');
    expect(section.text()).toContain('Join the zug Discord server');
    expect(section.find('a').attributes('href')).toBe('https://discord.gg/zug');
    expect(radio(wrapper, 'Daily digest: Discord').attributes()).toHaveProperty(
      'disabled',
    );

    await section
      .findAll('button')
      .find((b) => b.text().includes('Check again'))
      ?.trigger('click');
    await flushPromises();

    expect(
      radio(wrapper, 'Daily digest: Discord').attributes(),
    ).not.toHaveProperty('disabled');
  });
});

describe('email', () => {
  it('asks for a verified email before it can be chosen', async () => {
    respondWith(preferences({ channels: { email: { address: null } } }));
    const wrapper = await mountSettings();
    expect(channelSection(wrapper, 'email').text()).toContain(
      'Add a verified email address',
    );
    expect(radio(wrapper, 'Daily digest: Email').attributes()).toHaveProperty(
      'disabled',
    );
  });

  const testButton = (wrapper: VueWrapper) =>
    channelSection(wrapper, 'email')
      .findAll('button')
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
    refuseWith('Wait a minute before sending another test email', 429);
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
});

describe('guests', () => {
  it('can use app notifications but not Discord or email', async () => {
    userType.value = 'guest';
    respondWith(
      preferences({
        account: false,
        channels: {
          discord: { linked: false, inServer: false },
          email: { address: null },
        },
      }),
    );
    const wrapper = await mountSettings();

    expect(radio(wrapper, 'Every turn: App').attributes()).not.toHaveProperty(
      'disabled',
    );
    expect(radio(wrapper, 'Every turn: Discord').attributes()).toHaveProperty(
      'disabled',
    );
    expect(channelSection(wrapper, 'discord').text()).toContain(
      'Create an account',
    );
    expect(channelSection(wrapper, 'discord').find('button').exists()).toBe(
      false,
    );
    expect(channelSection(wrapper, 'email').text()).toContain(
      'Create an account',
    );
  });

  it('asks anonymous visitors to sign in instead', async () => {
    userType.value = 'anonymous';
    const wrapper = await mountSettings();
    expect(wrapper.text()).toContain('Sign in');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('turn sound', () => {
  const soundToggle = (wrapper: VueWrapper) =>
    wrapper.find('.sound input[type="checkbox"]');

  it('is off by default', async () => {
    respondWith(preferences());
    const toggle = soundToggle(await mountSettings());
    expect((toggle.element as HTMLInputElement).checked).toBe(false);
  });

  it('turns on, remembers it on this device and plays a preview', async () => {
    respondWith(preferences());
    const wrapper = await mountSettings();

    await soundToggle(wrapper).setValue(true);
    await flushPromises();

    expect(useTurnSound().soundEnabled.value).toBe(true);
    expect(localStorage.getItem('zug-turn-sound')).toBe('on');
    expect(playSound).toHaveBeenCalledTimes(1);
  });

  it('turns off without playing anything', async () => {
    useTurnSound().soundEnabled.value = true;
    respondWith(preferences());
    const wrapper = await mountSettings();

    await soundToggle(wrapper).setValue(false);
    await flushPromises();

    expect(localStorage.getItem('zug-turn-sound')).toBeNull();
    expect(playSound).not.toHaveBeenCalled();
  });

  it.each(['guest', 'anonymous'] as const)(
    'is available to %s visitors',
    async (type) => {
      userType.value = type;
      respondWith(preferences({ account: false }));
      expect(soundToggle(await mountSettings()).exists()).toBe(true);
    },
  );
});

describe('replay speed', () => {
  const speedRadio = (wrapper: VueWrapper, value: string) =>
    wrapper.find(`.replay-speed input[value="${value}"]`);

  // any speed but the default
  const otherSpeed = REPLAY_SPEED_OPTIONS.find(
    (o) => o.value !== DEFAULT_REPLAY_SPEED,
  )!.value;

  it('starts at the default speed', async () => {
    respondWith(preferences());
    const wrapper = await mountSettings();
    expect(
      (speedRadio(wrapper, DEFAULT_REPLAY_SPEED).element as HTMLInputElement)
        .checked,
    ).toBe(true);
  });

  it('changes and remembers it on this device', async () => {
    respondWith(preferences());
    const wrapper = await mountSettings();

    await speedRadio(wrapper, otherSpeed).setValue(true);
    await flushPromises();
    expect(useReplaySpeed().replaySpeed.value).toBe(otherSpeed);
    expect(localStorage.getItem('zug-replay-speed')).toBe(otherSpeed);

    // the default isn't stored
    await speedRadio(wrapper, DEFAULT_REPLAY_SPEED).setValue(true);
    await flushPromises();
    expect(localStorage.getItem('zug-replay-speed')).toBeNull();
  });

  it.each(['guest', 'anonymous'] as const)(
    'is available to %s visitors',
    async (type) => {
      userType.value = type;
      respondWith(preferences({ account: false }));
      expect(speedRadio(await mountSettings(), 'fast').exists()).toBe(true);
    },
  );
});

describe('welcome after sign-up', () => {
  const continueLink = (wrapper: VueWrapper) =>
    wrapper.findAll('a').find((a) => a.text().includes('Continue'));

  it('welcomes a new account and continues to where they signed up', async () => {
    route.query = { welcome: '1', next: '/match/abc' };
    respondWith(preferences());
    const wrapper = await mountSettings();
    expect(wrapper.text()).toContain('Welcome to zug!');
    expect(radio(wrapper, 'Every turn: App').exists()).toBe(true);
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
