import { ref, watch, type Ref } from 'vue';
import type { useZugClient } from '@/composables/useZugClient';
import { BOT_THINKING_MS } from '@/constants';
import { chooseTurnOrders, type BotLevel } from '@/game/bot';

/**
 * Drives a local client as a bot opponent. It reads only that client's
 * (player-filtered) state, so it can't see the human's pending orders.
 */
export function usePracticeBot(
  botClient: ReturnType<typeof useZugClient>,
  level: Ref<BotLevel>,
) {
  const botID = botClient.playerID.value as 0 | 1;
  const thinking = ref(false);
  let lastTurnPlayed = 0;

  watch(
    botClient.gameState,
    ({ G, ctx }) => {
      if (!ctx.activePlayers || ctx.gameover) return;
      if (ctx.activePlayers[botID] !== 'planning') return;
      if (ctx.turn === lastTurnPlayed) return;
      lastTurnPlayed = ctx.turn;
      thinking.value = true;

      // also lets the UI paint "thinking..." before the (blocking) search
      setTimeout(() => {
        try {
          const orders = chooseTurnOrders(G, botID, level.value);
          orders.forEach((order) => botClient.client.moves.addOrder(order));
          botClient.client.moves.endTurn();
        } finally {
          thinking.value = false;
        }
      }, BOT_THINKING_MS);
    },
    { immediate: true },
  );

  return { thinking };
}
