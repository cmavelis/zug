/**
 * Render tests for the match board.
 *
 * Each case builds real game state with the game definition (not hand-written
 * fixtures), then mounts BoardComponent the way MatchView and the tutorial
 * views do. They catch state that the game logic accepts but the UI can't
 * render, e.g. a missing `piecesToPlace` entry on turn 1.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import PrimeVue from 'primevue/config';
import Tooltip from 'primevue/tooltip';
import { Client } from 'boardgame.io/client';
import type { Ctx } from 'boardgame.io';

import BoardComponent from '@/components/BoardComponent.vue';
import {
  SimulChess,
  type GameSetupData,
  type GObject,
  type ZugGameObject,
} from '@/game/Game';
import { gameSetup } from '@/game/zugzwang/gameSetup';
import { validateTurnEnd } from '@/game/zugzwang/validators';
import { zb } from '@/game/zugzwang/boardNotation';
import {
  ADVANCED_ZUG_CONFIG,
  DEFAULT_ZUG_CONFIG,
} from '@/game/zugzwang/config';
import {
  blockAndScoreTutorial,
  fullOneMoveTutorial,
  oneMoveScoringTutorial,
  oneMoveTutorial,
} from '@/game/zugzwang/tutorialGames';

type PlayerID = 0 | 1 | null;

// the setup the lobby's "Basic"/"Advanced" buttons send to the server
const gameWithSetupData = (setupData: GameSetupData): ZugGameObject => ({
  ...SimulChess,
  setup: (ctx) => gameSetup(ctx, setupData),
});

const createClient = (game: ZugGameObject, playerID: PlayerID = 0) => {
  const client = Client({
    game,
    numPlayers: 2,
    playerID: playerID === null ? undefined : String(playerID),
    debug: false,
  });
  client.start();
  return client;
};

const mounted: VueWrapper[] = [];
afterEach(() => {
  mounted.splice(0).forEach((w) => w.unmount());
  vi.useRealTimers();
});

const mountBoard = (
  client: ReturnType<typeof createClient>,
  playerID: PlayerID,
  stateOverride?: (G: GObject) => GObject,
) => {
  const { G: rawG, ctx } = client.getState() as unknown as {
    G: GObject;
    ctx: Ctx;
  };
  const G = stateOverride ? stateOverride(rawG) : rawG;
  const wrapper = mount(BoardComponent, {
    props: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      client: client as any,
      state: G,
      ctx,
      config: G.config,
      playerID,
      showOrders: playerID !== null,
      isActiveTurn: true,
    },
    global: {
      // unstyled: jsdom cannot parse the CSS PrimeVue injects
      plugins: [[PrimeVue, { unstyled: true }]],
      directives: { tooltip: Tooltip },
    },
  });
  mounted.push(wrapper);
  return wrapper;
};

const pieceCount = (wrapper: VueWrapper) =>
  wrapper.findAll('[data-zug-piece-id]').length;

const endTurnButton = (wrapper: VueWrapper) =>
  wrapper.findAll('button').find((b) => b.text() === 'END TURN');

describe('BoardComponent: new match, turn 1', () => {
  const configs = {
    basic: DEFAULT_ZUG_CONFIG,
    advanced: ADVANCED_ZUG_CONFIG,
  };
  const seats: PlayerID[] = [0, 1, null];

  for (const [configName, config] of Object.entries(configs)) {
    for (const playerID of seats) {
      it(`renders a new ${configName}-config match for ${
        playerID === null ? 'a spectator' : `player ${playerID + 1}`
      }`, () => {
        const client = createClient(gameWithSetupData({ config }), playerID);
        const wrapper = mountBoard(client, playerID);

        expect(pieceCount(wrapper)).toBe(8);
        expect(wrapper.findAll('.board-square')).toHaveLength(16);
        const endTurn = endTurnButton(wrapper);
        expect(endTurn?.exists()).toBe(true);
        expect(endTurn?.attributes('disabled')).toBeDefined();
      });
    }
  }

  it('renders an empty-board match', () => {
    const client = createClient(
      gameWithSetupData({ config: DEFAULT_ZUG_CONFIG, empty: true }),
    );
    const wrapper = mountBoard(client, 0);
    expect(pieceCount(wrapper)).toBe(0);
  });
});

describe('BoardComponent: back-compat', () => {
  it('renders a match saved before piecesToPlace existed', () => {
    const client = createClient(
      gameWithSetupData({ config: DEFAULT_ZUG_CONFIG }),
    );
    const wrapper = mountBoard(client, 0, (G) => {
      const legacy = { ...G };
      delete legacy.piecesToPlace;
      return legacy;
    });
    expect(pieceCount(wrapper)).toBe(8);
  });

  it('renders a match saved before players existed', () => {
    const client = createClient(
      gameWithSetupData({ config: DEFAULT_ZUG_CONFIG }),
    );
    const wrapper = mountBoard(client, 1, (G) => {
      const legacy = { ...G };
      delete legacy.players;
      return legacy;
    });
    expect(pieceCount(wrapper)).toBe(8);
  });
});

describe('BoardComponent: after a turn resolves', () => {
  // a1 steps onto the far row and scores; b1 steps forward
  const scoringTurn = gameWithSetupData({
    config: {
      ...DEFAULT_ZUG_CONFIG,
      expectedNumberOrders: { 0: 1, 1: 1 },
    },
    initialState: {
      boardNotation: zb`
        |--|--|--|--|
        |--|--|--|--|
        |a1|--|--|--|
        |--|--|--|b1|
      `,
      orderNotation: 'a1mS,b1mN',
    },
  });

  const resolveTurn = (playerID: PlayerID) => {
    const client = createClient(scoringTurn, 0);
    client.moves.endTurn();
    client.updatePlayerID('1');
    client.moves.endTurn();
    client.updatePlayerID(playerID === null ? null : String(playerID));
    return client;
  };

  it('moves on to turn 2 with the scored piece ready to place again', () => {
    const client = resolveTurn(0);
    const { G, ctx } = client.getState() as unknown as {
      G: GObject;
      ctx: Ctx;
    };
    expect(ctx.turn).toBe(2);
    expect(G.score[0]).toBe(1);
    expect(G.piecesToPlace?.[0]).toHaveLength(4);
    expect(G.piecesToPlace?.[1]).toHaveLength(3);
  });

  for (const playerID of [0, 1, null] as PlayerID[]) {
    it(`renders turn 2 for ${
      playerID === null ? 'a spectator' : `player ${playerID + 1}`
    }`, () => {
      const client = resolveTurn(playerID);
      const wrapper = mountBoard(client, playerID);

      expect(pieceCount(wrapper)).toBe(1);
      if (playerID !== null) {
        // own place buttons are buttons; the opponent's are indicators
        const ownPlaceButtons = wrapper.findAll(
          '.place-button-group button',
        ).length;
        expect(ownPlaceButtons).toBe(playerID === 0 ? 4 : 3);
      }
    });
  }
});

describe('BoardComponent: place button hints', () => {
  // each player has one piece on the board, with its order given, and three
  // to place
  const placingTurn = gameWithSetupData({
    config: {
      ...DEFAULT_ZUG_CONFIG,
      expectedNumberOrders: { 0: 1, 1: 1 },
    },
    initialState: {
      boardNotation: zb`
        |--|--|--|--|
        |--|--|--|b1|
        |a1|--|--|--|
        |--|--|--|--|
      `,
      orderNotation: 'a1mN,b1mS',
    },
  });
  // the game only fills these in once a piece has left the board
  const withPiecesToPlace = (G: GObject): GObject => ({
    ...G,
    piecesToPlace: { 0: [2, 3, 4], 1: [2, 3, 4] },
  });
  const placeButtons = (wrapper: VueWrapper) =>
    wrapper.findAll('.place-button-group button');
  const haloedButtons = (wrapper: VueWrapper) =>
    placeButtons(wrapper).filter((b) => b.classes().includes('halo-box'));

  it.each([0, 1] as const)(
    'player %s: stop once the turn is locked in',
    async (playerID) => {
      const client = createClient(placingTurn, playerID);
      const wrapper = mountBoard(client, playerID, withPiecesToPlace);
      expect(placeButtons(wrapper)).toHaveLength(3);
      expect(haloedButtons(wrapper)).toHaveLength(3);

      client.moves.endTurn();
      const { G, ctx } = client.getState() as unknown as {
        G: GObject;
        ctx: Ctx;
      };
      expect(ctx.activePlayers?.[playerID]).toBe('resolution');
      await wrapper.setProps({ state: withPiecesToPlace(G), ctx });

      expect(placeButtons(wrapper)).toHaveLength(3);
      expect(haloedButtons(wrapper)).toHaveLength(0);
      for (const button of placeButtons(wrapper)) {
        expect(button.attributes('disabled')).toBeDefined();
      }
    },
  );
});

describe('BoardComponent: tutorials', () => {
  const tutorials: [string, ZugGameObject, 0 | 1, number][] = [
    ['one move', oneMoveTutorial, 0, 1],
    ['one move scoring', oneMoveScoringTutorial, 0, 2],
    ['tutorial 1 (full one move)', fullOneMoveTutorial, 1, 3],
    ['tutorial 2 (block and score)', blockAndScoreTutorial, 0, 6],
  ];

  for (const [name, game, playerID, pieces] of tutorials) {
    it(`renders the ${name} starting position`, () => {
      const client = createClient(game, playerID);
      const wrapper = mountBoard(client, playerID);
      expect(pieceCount(wrapper)).toBe(pieces);
    });
  }

  it('enables END TURN once every piece has an order', async () => {
    const client = createClient(oneMoveTutorial, 0);
    const wrapper = mountBoard(client, 0);
    expect(endTurnButton(wrapper)?.attributes('disabled')).toBeDefined();

    client.moves.addOrder({
      sourcePieceId: 0,
      toTarget: { x: 0, y: 1 },
      type: 'move-straight',
      priority: 2,
    });
    const { G } = client.getState() as unknown as { G: GObject };
    await wrapper.setProps({ state: G });

    expect(endTurnButton(wrapper)?.attributes('disabled')).toBeUndefined();
  });
});

describe('BoardComponent: random orders shortcut (dev only)', () => {
  const getG = (client: ReturnType<typeof createClient>) =>
    (client.getState() as unknown as { G: GObject }).G;
  const pressR = () =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }));

  it.each([0, 1] as const)(
    'fills a whole, endable turn for player %s',
    async (playerID) => {
      const client = createClient(
        gameWithSetupData({ config: DEFAULT_ZUG_CONFIG }),
        playerID,
      );
      mountBoard(client, playerID);

      pressR();
      await vi.waitFor(() =>
        expect(getG(client).orders[playerID]?.length).toBeGreaterThan(0),
      );
      const G = getG(client);
      expect(
        validateTurnEnd(
          playerID,
          G.orders,
          G.pieces,
          G.config.expectedNumberOrders,
        ).canEndTurn,
      ).toBe(true);
    },
  );

  it('keeps orders already given', async () => {
    const client = createClient(oneMoveTutorial, 0);
    const order = {
      sourcePieceId: 0,
      toTarget: { x: 0, y: 1 },
      type: 'move-straight',
      priority: 2,
    } as const;
    client.moves.addOrder(order);
    mountBoard(client, 0);

    pressR();
    await flushPromises();
    await vi.dynamicImportSettled();
    expect(getG(client).orders[0]?.[0]).toMatchObject(order);
  });

  it('does nothing for a spectator', async () => {
    const client = createClient(
      gameWithSetupData({ config: DEFAULT_ZUG_CONFIG }),
      null,
    );
    mountBoard(client, null);

    pressR();
    await vi.dynamicImportSettled();
    await flushPromises();
    expect(getG(client).orders[0] ?? []).toHaveLength(0);
    expect(getG(client).orders[1] ?? []).toHaveLength(0);
  });
});
