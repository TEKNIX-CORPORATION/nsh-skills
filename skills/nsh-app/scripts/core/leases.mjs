/**
 * "This app is being worked on with the current toolchain." An agent's work
 * spans many short commands, so a lease ends when it is given back or expires,
 * not when a process does. Each piece of work has one of its own, under a name
 * only whoever began it was told: nobody can end what somebody else is doing.
 */

const EXPIRES_MS = 60 * 60 * 1000;
/** After this nobody comes back to one that ran out. */
export const FORGOTTEN_MS = 24 * EXPIRES_MS;
const PREFIX = "lease-";

export function createLeases({ store, clock }) {
  const nameOf = (work, token) => `${PREFIX}${work}-${token}`;

  const within = (lease, ms) => lease !== null && Math.abs(clock.now() - lease.at) <= ms;
  const live = (name) => {
    const lease = store.read(name);
    return within(lease, EXPIRES_MS) ? lease : null;
  };

  return {
    /** Begins it, or says that it goes on. `edition` is the version of this skill that is at it; the one that began it stays. */
    hold(work, token, root, edition = null) {
      // What was never given back is cleared away by whoever comes next.
      for (const name of store.list(PREFIX)) if (!within(store.read(name), FORGOTTEN_MS)) store.remove(name);
      const name = nameOf(work, token);
      store.write(name, { at: clock.now(), root, edition: store.read(name)?.edition ?? edition });
    },
    release(work, token) {
      store.remove(nameOf(work, token));
    },
    /** Whether this piece of work was begun and not ended, however long ago. */
    known: (work, token) => store.read(nameOf(work, token)) !== null,
    editionOf: (work, token) => store.read(nameOf(work, token))?.edition ?? null,
    open: (work, token) => live(nameOf(work, token)) !== null,
    held: (work) => store.list(`${PREFIX}${work}-`).some((name) => live(name) !== null),
    /** The apps in the middle of work, by where they lie. */
    holders: () => [...new Set(store.list(PREFIX).map(live).filter(Boolean).map(({ root }) => root))].sort(),
  };
}
