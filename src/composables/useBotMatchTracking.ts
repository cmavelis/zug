import { watch, type Ref } from 'vue';
import { useAuth } from '@clerk/vue';
import { useUser } from '@/composables/useUser';
import type { BotLevel } from '@/game/bot';

/**
 * Records a practice match on the server: when it starts, when it ends, and
 * who played. Players without a login get a guest user, like joining a match.
 * Best-effort: failures never affect play.
 */
export function useBotMatchTracking({
  level,
  pointsToWin,
  winner,
  score,
}: {
  level: BotLevel;
  pointsToWin: number;
  // from the human's side: 0 = human, 1 = bot, -1 = tie
  winner: Ref<number | undefined>;
  // 0 = human's score, 1 = bot's score
  score: Ref<{ [side: number]: number } | undefined>;
}) {
  const { isLoaded, getToken } = useAuth();
  const { guestData, createNewGuest } = useUser();

  const getAuthHeader = async () => {
    // wait for Clerk, or a signed-in user would look anonymous and get a guest
    if (!isLoaded.value) {
      await new Promise<void>((resolve) => {
        const stop = watch(isLoaded, (loaded) => {
          if (!loaded) return;
          stop();
          resolve();
        });
      });
    }
    const clerkToken = await getToken.value();
    if (clerkToken) return clerkToken;
    return (guestData.value ?? (await createNewGuest())).token;
  };

  const started = (async () => {
    try {
      const authHeader = await getAuthHeader();
      const res = await fetch('/api/bot-matches', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authHeader}`,
        },
        body: JSON.stringify({ level, pointsToWin }),
      });
      if (!res.ok) return null;
      const { id } = await res.json();
      return id as string;
    } catch {
      return null;
    }
  })();

  watch(winner, async (w) => {
    if (w === undefined) return;
    const id = await started;
    if (!id) return;
    fetch(`/api/bot-matches/${id}/finish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        winner: w,
        score: score.value && [score.value[0], score.value[1]],
      }),
    }).catch(() => {});
  });
}
