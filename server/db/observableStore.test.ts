import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PostgresStore } from 'bgio-postgres';
import type { State } from 'boardgame.io';
import { ObservablePostgresStore, type StateChange } from './observableStore';

const players = { 0: { id: 0, name: 'a' }, 1: { id: 1, name: 'b' } };
const stateWithID = (_stateID: number) => ({ _stateID }) as unknown as State;
// listeners run on a later microtask so they don't hold up the move
const flush = () => new Promise((resolve) => setTimeout(resolve));

let store: ObservablePostgresStore;
let saveState: ReturnType<typeof vi.spyOn>;
const storedState = (state: State | undefined) =>
  vi
    .spyOn(PostgresStore.prototype, 'fetch')
    .mockResolvedValue({ state, metadata: { players } } as never);

beforeEach(() => {
  // constructing doesn't connect; fetch and setState are stubbed below
  store = new ObservablePostgresStore('postgres://localhost/unused', {
    logging: false,
  });
  saveState = vi
    .spyOn(PostgresStore.prototype, 'setState')
    .mockResolvedValue(undefined);
});

afterEach(() => vi.restoreAllMocks());

describe('ObservablePostgresStore', () => {
  test.each([
    ['an existing match', stateWithID(4)],
    ['the first write', undefined],
  ])('reports the change for %s', async (_name, prevState) => {
    storedState(prevState);
    const changes: StateChange[] = [];
    store.onStateChange((change) => void changes.push(change));

    const next = stateWithID(5);
    await store.setState('m1', next, []);
    await flush();

    expect(saveState).toHaveBeenCalledWith('m1', next, []);
    expect(changes).toEqual([
      { matchID: 'm1', prevState, state: next, players },
    ]);
  });

  test('ignores writes that are not newer than the stored state', async () => {
    storedState(stateWithID(5));
    const listener = vi.fn();
    store.onStateChange(listener);

    await store.setState('m1', stateWithID(5), []);
    await flush();

    expect(listener).not.toHaveBeenCalled();
  });

  test("doesn't report a change when saving fails", async () => {
    storedState(stateWithID(4));
    saveState.mockRejectedValue(new Error('db down'));
    const listener = vi.fn();
    store.onStateChange(listener);

    await expect(store.setState('m1', stateWithID(5), [])).rejects.toThrow(
      'db down',
    );
    await flush();

    expect(listener).not.toHaveBeenCalled();
  });

  test("a failing listener doesn't fail the move or other listeners", async () => {
    storedState(stateWithID(4));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const other = vi.fn();
    store.onStateChange(() => {
      throw new Error('listener bug');
    });
    store.onStateChange(other);

    await expect(
      store.setState('m1', stateWithID(5), []),
    ).resolves.toBeUndefined();
    await flush();

    expect(other).toHaveBeenCalledOnce();
    expect(console.error).toHaveBeenCalled();
  });
});
