// @vitest-environment jsdom
/**
 * Replaying the latest turn records it as seen: in the game while the player
 * is still planning, and on the page otherwise (after ending their turn, or
 * as a spectator), where the game refuses the move.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, shallowReactive } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { createLocalClient, useZugClient } from '@/composables/useZugClient';
import { useMatchHistory } from '@/composables/useMatchHistory';
import { SimulChess, type GObject, type ZugGameObject } from '@/game/Game';
import type { Ctx } from 'boardgame.io';
import type { SimulChessClient } from '@/game/App';
import { gameSetup } from '@/game/zugzwang/gameSetup';
import { DEFAULT_ZUG_CONFIG } from '@/game/zugzwang/config';
import { randomPlan } from '@/game/bot';

const game: ZugGameObject = {
  ...SimulChess,
  setup: (ctx) => gameSetup(ctx, { config: DEFAULT_ZUG_CONFIG }),
};

type Seat = ReturnType<typeof setupSeat>;
function setupSeat(seat: '0' | '1', matchID: string) {
  const zug = useZugClient(seat, game, matchID);
  const history = useMatchHistory({
    gameState: zug.gameState,
    matchClientOne: zug,
  });
  return { zug, history };
}
// a client with no seat (the local transport keeps one client per seat)
let spectators: ReturnType<typeof createLocalClient>[] = [];
function setupSpectator(matchID: string) {
  const client = createLocalClient(undefined, game, matchID);
  client.start();
  spectators.push(client);
  const gameState = shallowReactive({ G: {} as GObject, ctx: {} as Ctx });
  client.subscribe((state) => {
    if (!state) return;
    gameState.G = state.G as unknown as GObject;
    gameState.ctx = state.ctx;
  });
  const history = useMatchHistory({
    gameState,
    matchClientOne: { client } as unknown as SimulChessClient,
  });
  return { client, history };
}

let mounted: VueWrapper[] = [];
let matchCount = 0;
/** both players and a spectator of one fresh local match */
const mountMatch = () => {
  const matchID = `history-${matchCount++}`;
  let seats: [Seat, Seat, ReturnType<typeof setupSpectator>] | undefined;
  const wrapper = mount(
    defineComponent({
      setup() {
        seats = [
          setupSeat('0', matchID),
          setupSeat('1', matchID),
          setupSpectator(matchID),
        ];
        return () => h('div');
      },
    }),
  );
  mounted.push(wrapper);
  return seats!;
};

const endTurnRandomly = ({ zug }: Seat) => {
  const seat = zug.playerID.value as 0 | 1;
  randomPlan(zug.gameState.G, seat).forEach((order) =>
    zug.client.moves.addOrder(order),
  );
  zug.client.moves.endTurn();
};

const errors = vi.spyOn(console, 'error');
beforeEach(() => errors.mockClear());
afterEach(() => {
  mounted.forEach((w) => w.unmount());
  spectators.forEach((c) => c.stop());
  spectators = [];
  mounted = [];
});

describe('replaying the latest turn', () => {
  it('records it in the game while the player is planning', () => {
    const [one, two] = mountMatch();
    endTurnRandomly(one);
    endTurnRandomly(two);
    expect(two.zug.gameState.G.history).toHaveLength(1);
    expect(two.history.latestTurnWatched.value).toBe(false);

    two.history.replayLastTurn();

    expect(two.zug.gameState.G.players?.[1].seenLatestTurn).toBe(true);
    expect(two.history.latestTurnWatched.value).toBe(true);
    expect(errors).not.toHaveBeenCalled();
  });

  it('records it on the page once the player has ended their turn', () => {
    const [one, two] = mountMatch();
    endTurnRandomly(one);
    endTurnRandomly(two);
    // ends turn 2 without watching turn 1
    endTurnRandomly(one);
    expect(one.zug.gameState.ctx.activePlayers?.[0]).toBe('resolution');

    one.history.replayLastTurn();

    expect(one.history.latestTurnWatched.value).toBe(true);
    expect(one.zug.gameState.G.players?.[0].seenLatestTurn).toBe(false);
    expect(errors).not.toHaveBeenCalled();

    // until the next turn resolves
    endTurnRandomly(two);
    expect(one.zug.gameState.G.history).toHaveLength(2);
    expect(one.history.latestTurnWatched.value).toBe(false);
  });

  it('records it on the page for a spectator', () => {
    const [one, two, spectator] = mountMatch();
    endTurnRandomly(one);
    endTurnRandomly(two);

    spectator.history.replayLastTurn();

    expect(spectator.history.latestTurnWatched.value).toBe(true);
    expect(errors).not.toHaveBeenCalled();
  });
});
