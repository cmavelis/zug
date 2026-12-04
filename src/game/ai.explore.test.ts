/**
 * EXPLORATION: does boardgame.io's built-in bot support work for Zugzwang?
 * Run: npx vitest run --environment jsdom --root src/ game/ai.explore
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MCTSBot, RandomBot, Simulate } from 'boardgame.io/ai';
import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { CreateGameReducer, InitializeGame } from 'boardgame.io/internal';
import { SimulChess } from '@/game/Game';
import { gameSetup } from '@/game/zugzwang/gameSetup';
import { DEFAULT_ZUG_CONFIG } from '@/game/zugzwang/config';
import { enumerateForPlayer, makeEnumerate, ordersForPiece } from '@/game/ai';

const simEnumerate = makeEnumerate({ pruneSuicide: true, actForOtherPlayer: true });
const strictEnumerate = makeEnumerate({ pruneSuicide: true });

const setup = (ctx: any) => gameSetup(ctx, { config: DEFAULT_ZUG_CONFIG });
const game: any = { ...SimulChess, setup, ai: { enumerate: simEnumerate } };
// Same rules, but drops per-turn replay history (only the UI needs it)
const leanGame: any = {
  ...game,
  turn: {
    ...SimulChess.turn,
    onEnd: (ctx: any) => {
      const G = SimulChess.turn!.onEnd!(ctx) as any;
      if (G) G.history = [];
      return G;
    },
  },
};

const report: string[] = [];
const log = (...s: any[]) => report.push(s.join(' '));
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'debug').mockImplementation(() => {});
});
afterAll(() => {
  process.stdout.write('\n==== BOT EXPLORATION REPORT ====\n' + report.join('\n') + '\n');
});

const freshState = (g = game) => InitializeGame({ game: g, numPlayers: 2 });

describe('enumerate', () => {
  it('branching factor on the opening board', () => {
    const { G } = freshState();
    const mine = G.pieces.filter((p: any) => p.owner === 0);
    const pruned = mine.map((p: any) => ordersForPiece(G, p.id, { pruneSuicide: true }).length);
    const all = mine.map((p: any) => ordersForPiece(G, p.id).length);
    const combos = pruned.reduce((a: number, b: number) => a * b, 1);
    log(`orders per P0 piece: unpruned ${all}, pruned ${pruned} -> ${combos} order-sets/turn/player, ~${(combos ** 2 / 1e6).toFixed(0)}M joint`);
    expect(enumerateForPlayer(G, 0).length).toBe(all[0]);
  });
});

describe('reducer cost', () => {
  it('ms per action early vs late game, full vs lean (no history) game', async () => {
    for (const [name, g] of [['full', game], ['lean', leanGame]] as const) {
      const reducer = CreateGameReducer({ game: g });
      const bot = new RandomBot({ enumerate: simEnumerate, seed: 'r' });
      let state = freshState(g);
      const buckets: Record<number, number[]> = {};
      for (let i = 0; i < 3000 && !state.ctx.gameover; i++) {
        const { action } = await bot.play(state, '0');
        if (!action) break;
        const t0 = performance.now();
        state = reducer(state, action);
        const b = state.ctx.turn < 5 ? 1 : state.ctx.turn < 30 ? 2 : 3;
        (buckets[b] ||= []).push(performance.now() - t0);
      }
      log(
        `reducer (${name}): turns 1-4 ${avg(buckets[1]).toFixed(2)}ms/action, ` +
          `5-29 ${buckets[2] ? avg(buckets[2]).toFixed(2) : '-'}ms, ` +
          `30+ ${buckets[3] ? avg(buckets[3]).toFixed(2) : '-'}ms (ended turn ${state.ctx.turn})`,
      );
    }
  }, 120_000);
});

describe('RandomBot', () => {
  it('self-play completes games via Simulate', async () => {
    const N = 20;
    const results: { winner: any; turns: number; ms: number }[] = [];
    for (let i = 0; i < N; i++) {
      const t0 = performance.now();
      const { state } = await Simulate({
        game: leanGame,
        bots: new RandomBot({ enumerate: simEnumerate, seed: `s${i}` }),
        state: freshState(leanGame),
        depth: 5000,
      });
      results.push({ winner: state.ctx.gameover?.winner, turns: state.ctx.turn, ms: performance.now() - t0 });
    }
    const finished = results.filter((r) => r.winner !== undefined);
    log(
      `RandomBot self-play (lean): ${finished.length}/${N} finished, avg ${avg(results.map((r) => r.turns)).toFixed(1)} turns, ` +
        `${avg(results.map((r) => r.ms)).toFixed(0)}ms/game, winners ${JSON.stringify(results.map((r) => r.winner))}`,
    );
    expect(finished.length).toBe(N);
  }, 120_000);
});

describe('MCTSBot', () => {
  it('cost of ONE decision (a single addOrder) at various iteration counts', async () => {
    for (const iterations of [20, 100, 300]) {
      const bot = new MCTSBot({ game: leanGame, enumerate: simEnumerate, seed: 'x', iterations, playoutDepth: 50 });
      const t0 = performance.now();
      const { action, metadata } = await bot.play(freshState(leanGame), '0');
      const m = metadata as any;
      const decided = m.children.filter((c: any) => c.value > 0).length;
      log(
        `MCTS it=${iterations} depth=50: ${(performance.now() - t0).toFixed(0)}ms for one addOrder ` +
          `(x5 per turn); root children ${m.children.length}, children with any reward ${decided}; ` +
          `picked ${action?.payload.args?.[0]?.type}`,
      );
    }
  }, 300_000);

  it('MCTS with a scoring objective vs RandomBot', async () => {
    const makeMcts = (me: number) =>
      new MCTSBot({
        game: leanGame,
        enumerate: simEnumerate,
        iterations: 100,
        playoutDepth: 20,
        objectives: (G: any) => ({ ahead: { checker: () => G.score[me] > G.score[1 - me], weight: 1 } }),
      });
    const winners: any[] = [];
    const t0 = performance.now();
    for (let i = 0; i < 4; i++) {
      const { state } = await Simulate({
        game: leanGame,
        bots: { '0': makeMcts(0), '1': new RandomBot({ enumerate: simEnumerate }) } as any,
        state: freshState(leanGame),
        depth: 3000,
      });
      winners.push(state.ctx.gameover?.winner);
    }
    log(`MCTS(P0, 100 it, depth 20) vs Random(P1): winners ${JSON.stringify(winners)} in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  }, 600_000);
});

describe('Local transport bots', () => {
  for (const [label, enumerate] of [['strict', strictEnumerate], ['actForOtherPlayer', simEnumerate]] as const) {
    it(`bot as player 1, enumerate=${label}`, async () => {
      const errors: string[] = [];
      const onErr = (e: any) => errors.push(String(e?.message || e));
      process.on('unhandledRejection', onErr);
      process.on('uncaughtException', onErr);

      const human = Client({
        game: { ...game, ai: { enumerate } },
        multiplayer: Local({ bots: { '1': RandomBot as any } }),
        playerID: '0',
        matchID: `bot-${label}`,
      });
      human.start();
      await new Promise((r) => setTimeout(r, 1500));
      const s1 = human.getState()!;
      log(`Local[${label}] 1.5s, human idle: turn=${s1.ctx.turn} active=${JSON.stringify(s1.ctx.activePlayers)} humanOrders=${s1.G.orders[0].length}`);

      for (let i = 0; i < 20; i++) {
        const [a] = enumerateForPlayer(human.getState()!.G, 0, { pruneSuicide: true });
        if (!a) break;
        human.moves[a.move](...(a.args || []));
        if (a.move === 'endTurn') break;
      }
      await new Promise((r) => setTimeout(r, 1500));
      const s2 = human.getState()!;
      log(`Local[${label}] after human's 1 turn: turn=${s2.ctx.turn} active=${JSON.stringify(s2.ctx.activePlayers)}`);
      log(`Local[${label}] async errors: ${JSON.stringify([...new Set(errors)])}`);
      process.off('unhandledRejection', onErr);
      process.off('uncaughtException', onErr);
      human.stop();
    }, 30_000);
  }
});
