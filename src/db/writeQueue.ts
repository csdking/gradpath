export function createSerialQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(write: () => Promise<T>): Promise<T> => {
    const next = tail.then(write);
    tail = next.catch(() => undefined);
    return next;
  };
}

export function getChangedSerializedEntries(
  state: object,
  saved: ReadonlyMap<string, string>,
): [string, string][] {
  const changes: [string, string][] = [];
  for (const [key, value] of Object.entries(state)) {
    const serialized = JSON.stringify(value);
    if (serialized !== undefined && serialized !== saved.get(key)) {
      changes.push([key, serialized]);
    }
  }
  return changes;
}

export function createDebouncedSave<T>(
  write: (value: T) => Promise<void>,
  delay: number,
  retry: (error: unknown) => boolean = () => true,
) {
  const enqueue = createSerialQueue();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let revision = 0;
  let pending: { value: T; revision: number } | undefined;
  let waiting: { promise: Promise<void>; resolve: () => void; reject: (error: unknown) => void } | undefined;
  let active: Promise<void> | undefined;

  function flush(): Promise<void> {
    clearTimeout(timer);
    const batch = pending;
    if (!batch) return active ?? Promise.resolve();
    const waiter = waiting;
    pending = undefined;
    waiting = undefined;

    const result = enqueue(() => write(batch.value));
    active = result;
    void result.then(
      () => {
        if (active === result) active = undefined;
        waiter?.resolve();
      },
      (error) => {
        if (active === result) active = undefined;
        // Retry only the latest state, even if an older write fails in flight.
        if (batch.revision === revision && retry(error)) pending = batch;
        waiter?.reject(error);
      },
    );
    return result;
  }

  function schedule(value: T): Promise<void> {
    pending = { value, revision: ++revision };
    if (!waiting) {
      let resolve!: () => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<void>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      waiting = { promise, resolve, reject };
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      // The scheduled save's promise reports the write error to its callers.
      void flush().catch(() => undefined);
    }, delay);
    return waiting.promise;
  }

  return { schedule, flush };
}
