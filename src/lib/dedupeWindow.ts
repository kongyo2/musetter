export function createDedupeWindow(windowMs: number, maxEntries: number) {
  const seen = new Map<string, number>();

  return function isDuplicate(key: string): boolean {
    const now = Date.now();
    const prev = seen.get(key);
    if (prev !== undefined && now - prev < windowMs) {
      return true;
    }

    if (seen.size >= maxEntries) {
      for (const [k, t] of seen) {
        if (now - t >= windowMs) seen.delete(k);
      }
      while (seen.size >= maxEntries) {
        const oldest = seen.keys().next().value;
        if (oldest === undefined) break;
        seen.delete(oldest);
      }
    }

    seen.set(key, now);
    return false;
  };
}
