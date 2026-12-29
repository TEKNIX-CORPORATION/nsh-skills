/**
 * A lock that survives crashes. Each holder owns a numbered file and a dead
 * holder is succeeded by creating the next number, so two sessions that notice
 * the same dead holder can never both win and nobody deletes a live lock.
 */

const EXPIRES_MS = 45 * 60 * 1000;
const KEPT_FILES = 5;

function sameProcess(processes, recorded) {
  if (!recorded) return false;
  const seen = processes.look(recorded.pid);
  if (!seen.running) return false;
  return seen.started === null || recorded.started === null || seen.started === recorded.started;
}

/**
 * With `expires: false` a holder that merely slept for hours is still the
 * holder, where the machine can say when a process began; "never" means that
 * also where it cannot: better to wait for a stranger with a dead holder's
 * number than to go on beside one that is still at it.
 */
export function createLock({ store, processes, clock }, name, { expires = true } = {}) {
  const prefix = `lock-${name}-`;
  /** The file taken here. The same job started a second time takes one of its own, and is another holder. */
  let taken = null;

  function latest() {
    let top = 0;
    for (const file of store.list(prefix)) {
      const number = Number(file.slice(prefix.length));
      if (Number.isSafeInteger(number) && number > top) top = number;
    }
    return top;
  }

  function read(number) {
    return number > 0 ? store.read(`${prefix}${number}`) : null;
  }

  function alive(entry) {
    if (!entry || entry.released) return false;
    const age = clock.now() - entry.at;
    // Where no one can say when a process began, its number may be another's by now.
    const lasts = expires === "never" || (!expires && entry.owner?.started);
    if (!lasts && (age > EXPIRES_MS || age < -EXPIRES_MS)) return false;
    return sameProcess(processes, entry.owner) || sameProcess(processes, entry.child);
  }

  function mine(job) {
    const number = latest();
    const entry = number === taken ? read(number) : null;
    return entry && entry.job === job && !entry.released ? { number, entry } : null;
  }

  return {
    /** The live holder's job, or null. */
    holder() {
      const entry = read(latest());
      return alive(entry) ? entry.job : null;
    },

    acquire(job) {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const number = latest();
        if (alive(read(number))) return false;
        const entry = { job, owner: processes.self(), child: null, at: clock.now(), released: false };
        if (store.create(`${prefix}${number + 1}`, entry)) {
          taken = number + 1;
          for (let old = number + 1 - KEPT_FILES; old > 0 && store.read(`${prefix}${old}`); old -= 1) {
            store.remove(`${prefix}${old}`);
          }
          return true;
        }
      }
      return false;
    },

    owns(job) {
      return mine(job) !== null;
    },

    /** Says that the holder is still at it, for work that takes long. */
    renew(job) {
      const held = mine(job);
      if (held) store.write(`${prefix}${held.number}`, { ...held.entry, at: clock.now() });
    },

    /** Work the holder started: the lock stays held while it runs, even if the holder dies. */
    attachChild(job, pid) {
      const held = mine(job);
      if (!held) return;
      const seen = processes.look(pid);
      const child = seen.running ? { pid, started: seen.started } : null;
      store.write(`${prefix}${held.number}`, { ...held.entry, child });
    },

    release(job) {
      const held = mine(job);
      if (held) store.write(`${prefix}${held.number}`, { ...held.entry, released: true });
    },
  };
}
