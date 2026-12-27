/**
 * History controls on the practice (bot) page, driven through a real turn:
 * the human's orders are picked by the bot logic, the bot plays itself.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import PrimeVue from 'primevue/config';
import Tooltip from 'primevue/tooltip';

import PracticeMatch from '@/components/PracticeMatch.vue';
import type { Ctx } from 'boardgame.io';
import type { GObject } from '@/game/Game';
import { chooseTurnOrders } from '@/game/bot';
import { stripSecrets } from '@/game/common';
import {
  DEFAULT_REPLAY_SPEED,
  REPLAY_SPEED_OPTIONS,
  REPLAY_SPEEDS,
  useReplaySpeed,
} from '@/composables/useReplaySpeed';
import type * as ZugClientModule from '@/composables/useZugClient';
import type * as ConstantsModule from '@/constants';

type ZugClient = ReturnType<typeof ZugClientModule.useZugClient>;
const clients = vi.hoisted(() => [] as ZugClient[]);

// don't wait out the bot's thinking time every turn
vi.mock('@/constants', async (importOriginal) => ({
  ...(await importOriginal<typeof ConstantsModule>()),
  BOT_THINKING_MS: 50,
}));
// tracking talks to Clerk and the server
vi.mock('@/composables/useBotMatchTracking', () => ({
  useBotMatchTracking: () => {},
}));
// keep a handle on the human's client so the test can play its turn
vi.mock('@/composables/useZugClient', async (importOriginal) => {
  const original = await importOriginal<typeof ZugClientModule>();
  return {
    ...original,
    useZugClient: (...args: Parameters<typeof original.useZugClient>) => {
      const client = original.useZugClient(...args);
      clients.push(client);
      return client;
    },
  };
});

const mounted: VueWrapper[] = [];
afterEach(() => {
  useReplaySpeed().replaySpeed.value = DEFAULT_REPLAY_SPEED;
  mounted.splice(0).forEach((w) => w.unmount());
  clients.splice(0);
  vi.useRealTimers();
});

const mountPractice = (humanPlayer?: 0 | 1, pointsToWin = 4) => {
  const wrapper = mount(PracticeMatch, {
    props: { level: 'easy', pointsToWin, humanPlayer },
    global: {
      // unstyled: jsdom cannot parse the CSS PrimeVue injects
      plugins: [[PrimeVue, { unstyled: true }]],
      directives: { tooltip: Tooltip },
    },
  });
  mounted.push(wrapper);
  return wrapper;
};

const getState = (client: ZugClient) =>
  client.client.getState() as unknown as { G: GObject; ctx: Ctx };
const getG = (client: ZugClient) => getState(client).G;

/** play the human's turn, then wait for the bot's turn and resolution */
const playTurn = async (human: ZugClient) => {
  const seat = human.playerID.value as 0 | 1;
  const orders = chooseTurnOrders(
    stripSecrets(getG(human), String(seat)),
    seat,
    'easy',
  );
  const turnsPlayed = getG(human).history.length;
  orders.forEach((order) => human.client.moves.addOrder(order));
  human.client.moves.endTurn();
  await vi.waitFor(() =>
    expect(getG(human).history).toHaveLength(turnsPlayed + 1),
  );
  await flushPromises();
};

const label = (wrapper: VueWrapper) => wrapper.find('.history-label').text();
const button = (wrapper: VueWrapper, name: string) => {
  const found = wrapper
    .findAll('.history-controls button')
    .find((b) => b.attributes('aria-label') === name || b.text() === name);
  if (!found) throw new Error(`no "${name}" button`);
  return found;
};
const prevTurn = (w: VueWrapper) => button(w, 'Prev turn');
const back = (w: VueWrapper) => button(w, 'Step back');
const forward = (w: VueWrapper) => button(w, 'Step forward');
const replay = (w: VueWrapper) => button(w, 'Replay');
const haloed = (w: VueWrapper) =>
  w.find('.history-buttons').classes().includes('halo-box');
const stop = (w: VueWrapper) => button(w, 'Stop');
const current = (w: VueWrapper) => button(w, 'Current');
const pieceCount = (w: VueWrapper) => w.findAll('[data-zug-piece-id]').length;

describe('PracticeMatch seats', () => {
  it('seats the human as player 2 by default', () => {
    mountPractice();
    const [human, bot] = clients;

    expect(human.playerID.value).toBe(1);
    expect(bot.playerID.value).toBe(0);
  });
});

describe('PracticeMatch replay speed', () => {
  const speedOption = (w: VueWrapper, name: string) =>
    w.find(`.replay-speed [role="radio"][aria-label="${name}"]`);

  it('shows the setting below the history controls and changes it', async () => {
    const wrapper = mountPractice();
    expect(wrapper.find('.replay-speed').text()).toContain('Replay speed');
    expect(wrapper.find('.history-controls + .replay-speed').exists()).toBe(
      true,
    );

    const labelOf = (speed: string) =>
      REPLAY_SPEED_OPTIONS.find((o) => o.value === speed)!.label;
    expect(
      speedOption(wrapper, labelOf(DEFAULT_REPLAY_SPEED)).attributes(
        'aria-checked',
      ),
    ).toBe('true');
    // pick each speed in turn, ending back on the default
    const others = REPLAY_SPEED_OPTIONS.filter(
      (o) => o.value !== DEFAULT_REPLAY_SPEED,
    );
    for (const { value, label } of [
      ...others,
      { value: DEFAULT_REPLAY_SPEED, label: labelOf(DEFAULT_REPLAY_SPEED) },
    ]) {
      await speedOption(wrapper, label).trigger('click');
      expect(useReplaySpeed().replaySpeed.value).toBe(value);
      expect(speedOption(wrapper, label).attributes('aria-checked')).toBe(
        'true',
      );
    }
  });
});

describe('PracticeMatch history controls', () => {
  it('are disabled before any turn has been played', () => {
    const wrapper = mountPractice();

    expect(label(wrapper)).toBe('Current turn');
    expect(prevTurn(wrapper).attributes('disabled')).toBeDefined();
    expect(back(wrapper).attributes('disabled')).toBeDefined();
    expect(forward(wrapper).attributes('disabled')).toBeDefined();
    expect(replay(wrapper).attributes('disabled')).toBeDefined();
    expect(current(wrapper).attributes('disabled')).toBeDefined();
  });

  it.each([undefined, 0, 1] as const)(
    'step through the last turn and replay it (human seat: %s)',
    async (humanPlayer) => {
      const wrapper = mountPractice(humanPlayer);
      const [human] = clients;
      await playTurn(human);
      const steps = getG(human).history[0].length;

      // replay replaces the GO! button, highlighted until the turn is watched
      expect(wrapper.text()).not.toContain('GO!');
      expect(replay(wrapper).classes()).toContain('unseen');
      expect(haloed(wrapper)).toBe(true);
      expect(haloed(wrapper)).toBe(true);

      // a resolved turn is shown from its first step
      expect(label(wrapper)).toBe(`Turn 1, step 1/${steps}`);
      expect(back(wrapper).attributes('disabled')).toBeDefined();

      await forward(wrapper).trigger('click');
      expect(label(wrapper)).toBe(`Turn 1, step 2/${steps}`);
      await back(wrapper).trigger('click');
      expect(label(wrapper)).toBe(`Turn 1, step 1/${steps}`);

      // stepping past the last step returns to the turn being planned
      for (let i = 0; i < steps; i++) await forward(wrapper).trigger('click');
      expect(label(wrapper)).toBe('Current turn');
      expect(forward(wrapper).attributes('disabled')).toBeDefined();
      // no halo while planning, though the turn hasn't been replayed yet
      expect(replay(wrapper).classes()).toContain('unseen');
      expect(haloed(wrapper)).toBe(false);

      // and back again lands on the last turn's final step
      await back(wrapper).trigger('click');
      expect(label(wrapper)).toBe(`Turn 1, step ${steps}/${steps}`);

      await replay(wrapper).trigger('click');
      expect(label(wrapper)).toBe(`Turn 1, step 1/${steps}`);

      // while it plays, replay becomes stop
      await stop(wrapper).trigger('click');
      expect(label(wrapper)).toBe(`Turn 1, step 1/${steps}`);
      expect(replay(wrapper).classes()).not.toContain('unseen');
      expect(haloed(wrapper)).toBe(false);
      expect(haloed(wrapper)).toBe(false);

      // jumps straight back, cutting the replay short
      await replay(wrapper).trigger('click');
      expect(current(wrapper).attributes('disabled')).toBeUndefined();
      await current(wrapper).trigger('click');
      expect(label(wrapper)).toBe('Current turn');
      expect(current(wrapper).attributes('disabled')).toBeDefined();
      expect(replay(wrapper).exists()).toBe(true);
    },
  );

  it('play one replay at a time, and stop it', async () => {
    const wrapper = mountPractice();
    const [human] = clients;
    await playTurn(human);
    const steps = getG(human).history[0].length;
    const delay = REPLAY_SPEEDS[DEFAULT_REPLAY_SPEED];
    vi.useFakeTimers();

    await replay(wrapper).trigger('click');
    await vi.advanceTimersByTimeAsync(delay);
    expect(label(wrapper)).toBe(`Turn 1, step 2/${steps}`);

    // a stopped replay stays where it is
    await stop(wrapper).trigger('click');
    await vi.advanceTimersByTimeAsync(delay * steps);
    expect(label(wrapper)).toBe(`Turn 1, step 2/${steps}`);

    // stepping by hand also stops it
    await replay(wrapper).trigger('click');
    await forward(wrapper).trigger('click');
    expect(label(wrapper)).toBe(`Turn 1, step 2/${steps}`);
    await vi.advanceTimersByTimeAsync(delay * steps);
    expect(label(wrapper)).toBe(`Turn 1, step 2/${steps}`);

    // a new replay starts from the top at the usual pace
    await replay(wrapper).trigger('click');
    expect(label(wrapper)).toBe(`Turn 1, step 1/${steps}`);
    await vi.advanceTimersByTimeAsync(delay);
    expect(label(wrapper)).toBe(`Turn 1, step 2/${steps}`);
    await vi.runAllTimersAsync();
    expect(label(wrapper)).toBe('Current turn');
    expect(replay(wrapper).exists()).toBe(true);
  });

  it.each(['slow', 'normal', 'fast'] as const)(
    'replay steps at the %s speed setting',
    async (speed) => {
      useReplaySpeed().replaySpeed.value = speed;
      const wrapper = mountPractice();
      const [human] = clients;
      await playTurn(human);
      const steps = getG(human).history[0].length;
      const delay = REPLAY_SPEEDS[speed];
      vi.useFakeTimers();

      await replay(wrapper).trigger('click');
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(label(wrapper)).toBe(`Turn 1, step 1/${steps}`);
      await vi.advanceTimersByTimeAsync(1);
      expect(label(wrapper)).toBe(`Turn 1, step 2/${steps}`);
    },
  );

  it("go back a turn at a time, to each turn's first step", async () => {
    const wrapper = mountPractice();
    const [human] = clients;
    await playTurn(human);
    await playTurn(human);
    const [turnOne, turnTwo] = getG(human).history;

    await current(wrapper).trigger('click');
    expect(label(wrapper)).toBe('Current turn');

    await prevTurn(wrapper).trigger('click');
    expect(label(wrapper)).toBe(`Turn 2, step 1/${turnTwo.length}`);
    // part way through a turn, it goes back to that turn's first step
    await forward(wrapper).trigger('click');
    await prevTurn(wrapper).trigger('click');
    expect(label(wrapper)).toBe(`Turn 2, step 1/${turnTwo.length}`);
    await prevTurn(wrapper).trigger('click');
    expect(label(wrapper)).toBe(`Turn 1, step 1/${turnOne.length}`);
    expect(prevTurn(wrapper).attributes('disabled')).toBeDefined();

    await forward(wrapper).trigger('click');
    expect(prevTurn(wrapper).attributes('disabled')).toBeUndefined();
    await prevTurn(wrapper).trigger('click');
    expect(label(wrapper)).toBe(`Turn 1, step 1/${turnOne.length}`);
  });
});

describe('PracticeMatch game over', () => {
  it('replaying the final turn ends on the scoring frame', async () => {
    const wrapper = mountPractice(undefined, 1);
    const [human] = clients;
    for (let turn = 0; turn < 60 && !getState(human).ctx.gameover; turn++) {
      // like a player, plan each turn from the live board
      if (label(wrapper) !== 'Current turn') {
        await current(wrapper).trigger('click');
      }
      await playTurn(human);
    }
    const { G, ctx } = getState(human);
    expect(ctx.gameover).toBeDefined();

    const finalTurn = G.history[G.history.length - 1];
    const scoringFrame = finalTurn[finalTurn.length - 2];
    const lastStep = finalTurn.length - 2;
    // the frame still has the pieces that scored; the final state does not
    expect(scoringFrame.pieces.length).toBeGreaterThan(G.pieces.length);

    // the final turn waits at its first step, with replay highlighted
    await flushPromises();
    expect(label(wrapper)).toBe(`Turn ${G.history.length}, step 1/${lastStep}`);
    expect(replay(wrapper).classes()).toContain('unseen');
    expect(haloed(wrapper)).toBe(true);

    // the replay plays through and stops on the scoring frame
    vi.useFakeTimers();
    await replay(wrapper).trigger('click');
    await vi.runAllTimersAsync();
    expect(label(wrapper)).toBe('End of game');
    expect(pieceCount(wrapper)).toBe(scoringFrame.pieces.length);
    // watching the final turn clears the highlight
    expect(replay(wrapper).classes()).not.toContain('unseen');
    expect(haloed(wrapper)).toBe(false);

    // stepping skips the frame where the scoring pieces are already gone
    await back(wrapper).trigger('click');
    expect(label(wrapper)).toBe(
      `Turn ${G.history.length}, step ${lastStep}/${lastStep}`,
    );
    await forward(wrapper).trigger('click');
    expect(label(wrapper)).toBe('End of game');
  });
});
