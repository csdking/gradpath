/** Acquire synchronously so events in the same render cannot start duplicate work. */
export async function runExclusive<T>(gate: { current: boolean }, action: () => Promise<T>): Promise<T | undefined> {
  if (gate.current) return undefined;
  gate.current = true;
  try {
    return await action();
  } finally {
    gate.current = false;
  }
}
