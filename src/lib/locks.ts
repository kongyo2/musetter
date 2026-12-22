interface LockEntry {
  promise: Promise<void>;
  resolve: () => void;
}

const lockQueue: LockEntry[] = [];
let isLocked = false;

export async function acquirePostCreationLock(): Promise<() => void> {
  if (isLocked) {
    let resolveWait: () => void;
    const waitPromise = new Promise<void>((resolve) => {
      resolveWait = resolve;
    });
    lockQueue.push({ promise: waitPromise, resolve: resolveWait! });
    await waitPromise;
  }
  
  isLocked = true;
  
  return () => {
    const next = lockQueue.shift();
    if (next) {
      next.resolve();
    } else {
      isLocked = false;
    }
  };
}

const keyedLockQueues = new Map<string, Promise<void>>();

export function rewardLockKey(userId: number): string {
  return `reward:${userId}`;
}

export async function acquireKeyedLock(key: string): Promise<() => void> {
  const previous = keyedLockQueues.get(key) ?? Promise.resolve();
  let resolveNext!: () => void;
  const next = new Promise<void>((resolve) => {
    resolveNext = resolve;
  });
  keyedLockQueues.set(key, next);

  await previous;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    resolveNext();
    if (keyedLockQueues.get(key) === next) {
      keyedLockQueues.delete(key);
    }
  };
}
