// A caller arriving mid-refresh needs a snapshot that starts after its mutation.
// Share one trailing request among those callers, including push notifications.
export function queueRefresh(load: () => Promise<void>): () => Promise<void> {
  let active: Promise<void> | undefined;
  let queued: Promise<void> | undefined;
  const begin = () => {
    queued = undefined;
    active = load().finally(() => { active = undefined; });
    return active;
  };
  return () => {
    if (queued) return queued;
    if (!active) return begin();
    queued = active.then(begin, begin);
    return queued;
  };
}
