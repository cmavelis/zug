import { onMounted, onUnmounted, watch, type Ref } from 'vue';
import { getMatchData } from '@/composables/useMatch';
import { getServerURL } from '@/utils';

const server = getServerURL();
// identifies this page load, so one hidden tab doesn't hide another that's
// open on the same match (randomUUID needs https, which LAN testing lacks)
const tabID = Math.random().toString(36).slice(2);

// with no input for this long, a visible tab counts as unattended, like
// Slack's "10 minutes after Slack stops detecting cursor activity"
export const IDLE_AFTER_MS = 5 * 60 * 1000;
const IDLE_CHECK_MS = 30 * 1000;
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel'];

/**
 * Tells the server whether the player is watching this match: the tab is
 * visible and has had input recently. A background or unattended tab keeps its
 * socket connected, so without this the server thinks the player is watching
 * and skips their "your turn" notification.
 */
export const useMatchVisibility = (
  matchID: string,
  playerID: Ref<number | null>,
) => {
  let lastActivity = Date.now();
  let lastReported: boolean | undefined;
  let idleCheck: ReturnType<typeof setInterval> | undefined;

  const isWatching = () =>
    document.visibilityState === 'visible' &&
    Date.now() - lastActivity < IDLE_AFTER_MS;

  const report = (watching: boolean, force = false) => {
    if (!force && watching === lastReported) return;
    const credentials = getMatchData(matchID)?.token;
    if (playerID.value === null || !credentials) return;
    lastReported = watching;
    fetch(`${server}/games/zug/${matchID}/visibility`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerID: playerID.value,
        credentials,
        tabID,
        visible: watching,
      }),
      // let the report finish as the page is backgrounded or closed
      keepalive: true,
    }).catch(() => {});
  };

  const onActivity = () => {
    lastActivity = Date.now();
    // only does anything when coming back from idle
    report(isWatching());
  };

  const onVisibilityChange = () => {
    // returning to the tab is activity in itself
    if (document.visibilityState === 'visible') lastActivity = Date.now();
    report(isWatching());
  };

  // Reloading or closing the page doesn't fire visibilitychange, so without
  // this the server keeps this tab's last "watching" report indefinitely.
  const onPageHide = () => report(false);
  // restored from the back/forward cache after a pagehide
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) report(isWatching(), true);
  };

  // the seat (or its credentials) changed, so the server needs a fresh report
  watch(playerID, () => report(isWatching(), true), { immediate: true });

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    for (const type of ACTIVITY_EVENTS) {
      window.addEventListener(type, onActivity, { passive: true });
    }
    idleCheck = setInterval(() => report(isWatching()), IDLE_CHECK_MS);
  });

  onUnmounted(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    for (const type of ACTIVITY_EVENTS) {
      window.removeEventListener(type, onActivity);
    }
    clearInterval(idleCheck);
    // leaving the match page within the app
    report(false);
  });
};
