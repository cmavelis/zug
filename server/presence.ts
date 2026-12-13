// Whether a player is looking at a match. A socket stays connected while its
// tab is in the background, so `isConnected` alone can't tell us whether a
// "your turn" push is needed. Match pages report their visibility here; a
// visible tab with no recent input reports as hidden (see useMatchVisibility).
//
// In memory only: after a restart, nothing is known until tabs report again,
// which falls back to trusting `isConnected` like before.

type SeatKey = `${string}:${number}`;

// seat -> (tab id -> visible)
const seats = new Map<SeatKey, Map<string, boolean>>();

const seatKey = (matchID: string, playerID: number): SeatKey =>
  `${matchID}:${playerID}`;

export const reportVisibility = (
  matchID: string,
  playerID: number,
  tabID: string,
  visible: boolean,
) => {
  const key = seatKey(matchID, playerID);
  const tabs = seats.get(key) ?? new Map<string, boolean>();
  tabs.set(tabID, visible);
  seats.set(key, tabs);
};

// True unless every tab that has reported for this seat is hidden. A seat with
// no reports (e.g. an older client) counts as visible, so connected players
// aren't notified, as before.
export const isSeatVisible = (matchID: string, playerID: number) => {
  const tabs = seats.get(seatKey(matchID, playerID));
  if (!tabs || tabs.size === 0) return true;
  return [...tabs.values()].some(Boolean);
};

export const forgetMatch = (matchID: string) => {
  for (const key of seats.keys()) {
    if (key.startsWith(`${matchID}:`)) seats.delete(key);
  }
};
