import { PostgresStore } from 'bgio-postgres';
import type { LogEntry, Server, State } from 'boardgame.io';

export interface StateChange {
  matchID: string;
  prevState: State | undefined;
  state: State;
  players: Server.MatchData['players'] | undefined;
}
type StateChangeListener = (change: StateChange) => void | Promise<void>;

/**
 * Lets the server react to moves, e.g. to send "your turn" notifications.
 * Sequelize hooks on Match can't do this: since bgio-postgres 1.0.16, moves
 * are saved with instance.update(), which never fires beforeUpsert, so this
 * wraps setState (part of boardgame.io's storage API) instead.
 */
export class ObservablePostgresStore extends PostgresStore {
  private listeners: StateChangeListener[] = [];

  onStateChange(listener: StateChangeListener) {
    this.listeners.push(listener);
  }

  async setState(id: string, state: State, deltalog?: LogEntry[]) {
    // boardgame.io queues updates per match, so nothing else writes this
    // match between this read and the write below
    const { state: prevState, metadata } = await this.fetch(id, {
      state: true,
      metadata: true,
    });
    await super.setState(id, state, deltalog);
    // super ignores writes that aren't newer than the stored state
    if (prevState && prevState._stateID >= state._stateID) return;

    const change = {
      matchID: id,
      prevState,
      state,
      players: metadata?.players,
    };
    for (const listener of this.listeners) {
      // don't hold up the move, and don't let a listener's error fail it
      Promise.resolve()
        .then(() => listener(change))
        .catch((error) => console.error('state change listener failed', error));
    }
  }
}
