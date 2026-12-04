/**
 * Practice bot: one-turn lookahead.
 *
 * Samples candidate order sets for the bot, resolves each one against the same
 * batch of random opponent order sets with the real orderResolver, and keeps
 * the candidate with the best average outcome.
 */
import { cloneDeep } from 'lodash';
import type { GameState, GObject } from '@/game/Game';
import type { Order } from '@/game/orders';
import { orderResolver } from '@/game/orders';
import { enumerateForPlayer } from '@/game/ai';

export type BotLevel = 'easy' | 'normal' | 'hard';

export const BOT_LEVELS: Record<
  BotLevel,
  { candidates: number; opponentSamples: number }
> = {
  easy: { candidates: 1, opponentSamples: 0 }, // a random (non-suicidal) turn
  normal: { candidates: 60, opponentSamples: 10 },
  hard: { candidates: 120, opponentSamples: 16 },
};

type Rng = () => number;

/** a full random turn for `owner`, built on top of orders already queued */
export function randomPlan(
  G: GameState,
  owner: 0 | 1,
  rng: Rng = Math.random,
): Order[] {
  const plan: Order[] = [...(G.orders[owner] || [])];
  const working: GameState = { ...G, orders: { ...G.orders, [owner]: plan } };
  for (let i = 0; i < 16; i++) {
    const options = enumerateForPlayer(working, owner, { pruneSuicide: true });
    const addOrders = options.filter((o) => o.move === 'addOrder');
    if (addOrders.length === 0) break;
    plan.push(addOrders[Math.floor(rng() * addOrders.length)].args![0]);
  }
  return plan.slice((G.orders[owner] || []).length);
}

/** resolve one turn on a copy of G and score it from `me`'s point of view */
export function evaluatePlans(
  G: GameState,
  me: 0 | 1,
  myPlan: Order[],
  oppPlan: Order[],
): number {
  const opp = (1 - me) as 0 | 1;
  const sim = cloneDeep({ ...G, history: [] }) as GObject;
  sim.orders = { [me]: [...myPlan], [opp]: [...oppPlan] };
  let after: GObject;
  try {
    after = orderResolver({ G: sim });
  } catch {
    return -Infinity;
  }
  const { board } = after.config;
  const progress = (owner: 0 | 1) =>
    after.pieces
      .filter((p) => p.owner === owner)
      .reduce(
        (sum, p) => sum + (owner === 0 ? p.position.y : board.y - 1 - p.position.y),
        0,
      );
  const count = (owner: 0 | 1) =>
    after.pieces.filter((p) => p.owner === owner).length;
  const scored = (owner: 0 | 1) => after.score[owner] - G.score[owner];

  return (
    100 * (scored(me) - scored(opp)) +
    3 * (progress(me) - progress(opp)) +
    2 * (count(me) - count(opp))
  );
}

/**
 * Pick the bot's orders for this turn. `G` should be the bot's own (filtered)
 * view: opponent orders are never read, only sampled.
 */
export function chooseTurnOrders(
  G: GameState,
  me: 0 | 1,
  level: BotLevel = 'normal',
  rng: Rng = Math.random,
): Order[] {
  const { candidates, opponentSamples } = BOT_LEVELS[level];
  const opp = (1 - me) as 0 | 1;
  const blankView: GameState = { ...G, orders: { [me]: [], [opp]: [] } };

  if (candidates <= 1) return randomPlan(blankView, me, rng);

  // orderResolver logs every step (and console.error+trace on missed
  // attacks); mute it so hundreds of simulations don't flood the console
  const { log, error, trace } = console;
  console.log = console.error = console.trace = () => {};
  try {
    // shared opponent samples -> fairer comparison between candidates
    const oppPlans = Array.from({ length: opponentSamples }, () =>
      randomPlan(blankView, opp, rng),
    );
    let best: Order[] = [];
    let bestValue = -Infinity;
    for (let i = 0; i < candidates; i++) {
      const plan = randomPlan(blankView, me, rng);
      const value =
        oppPlans.reduce((sum, oppPlan) => sum + evaluatePlans(G, me, plan, oppPlan), 0) /
        oppPlans.length;
      if (value > bestValue) {
        best = plan;
        bestValue = value;
      }
    }
    return best;
  } finally {
    Object.assign(console, { log, error, trace });
  }
}
