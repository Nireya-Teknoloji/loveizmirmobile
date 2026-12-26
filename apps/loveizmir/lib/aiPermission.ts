// Never share a grant across accounts, app restarts or a revoke/regrant cycle.
export function createAiPermission() {
  let current: AbortController | undefined;
  let pending: Promise<boolean> | undefined;
  let generation = 0;
  return {
    signal: () => current?.signal,
    request(prompt: () => Promise<boolean>) {
      if (current) return Promise.resolve(true);
      const version = generation;
      pending ??= prompt().then((ok) => {
        if (version !== generation) return false;
        pending = undefined;
        if (ok) current = new AbortController();
        return ok;
      });
      return pending;
    },
    revoke() {
      generation++;
      pending = undefined;
      current?.abort();
      current = undefined;
    },
  };
}
