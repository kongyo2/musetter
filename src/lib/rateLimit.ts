import { getDb, saveDbSoon } from "@/lib/db";

interface RateLimitEntry {
  count: number;
  resetTime: number;
  blockedUntil?: number;
}

const rateLimitStore = new Map<string, RateLimitEntry>();
const violationCount = new Map<string, number>();

interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  noBlock?: boolean;
  persist?: boolean;
}

const defaultConfig: RateLimitConfig = {
  windowMs: 60 * 1000,
  maxRequests: 60,
};

let warnedAboutRedis = false;
function warnIfNoRedis() {
  if (!warnedAboutRedis && process.env.NODE_ENV === "production" && !process.env.REDIS_URL) {
    console.warn(
      "⚠️ SECURITY WARNING: Using in-memory rate limiting in production. " +
        "This is NOT secure. Please configure REDIS_URL for rate limiting. " +
        "In-memory rate limiting can be bypassed by server restarts or in distributed environments.",
    );
    warnedAboutRedis = true;
  }
}

type SqlJsDb = {
  run: (sql: string, params?: unknown[]) => unknown;
  exec: (sql: string) => unknown;
};
let rateLimitTablePromise: Promise<SqlJsDb> | null = null;
let rlWriteChain: Promise<void> = Promise.resolve();
function getRateLimitDbAsync(): Promise<SqlJsDb> {
  if (!rateLimitTablePromise) {
    rateLimitTablePromise = (async (): Promise<SqlJsDb> => {
      const db = (await getDb()) as unknown as SqlJsDb;
      db.run(
        "CREATE TABLE IF NOT EXISTS rate_limits (identifier TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_time INTEGER NOT NULL, blocked_until INTEGER, violations INTEGER NOT NULL DEFAULT 0)",
      );
      return db;
    })();
    rateLimitTablePromise.catch(() => {
      rateLimitTablePromise = null;
    });
  }
  return rateLimitTablePromise;
}
function persistRateLimit(key: string, entry: RateLimitEntry, persist = true): void {
  if (!persist) return;
  const count = entry.count;
  const resetTime = entry.resetTime;
  const blockedUntil = entry.blockedUntil ?? null;
  const violations = violationCount.get(key) || 0;
  rlWriteChain = rlWriteChain.then(async () => {
    try {
      const db = await getRateLimitDbAsync();
      db.run(
        "INSERT OR REPLACE INTO rate_limits (identifier, count, reset_time, blocked_until, violations) VALUES (?, ?, ?, ?, ?)",
        [key, count, resetTime, blockedUntil, violations],
      );
      void saveDbSoon();
    } catch {}
  });
}
function deletePersistedRateLimit(key: string): void {
  rlWriteChain = rlWriteChain.then(async () => {
    try {
      const db = await getRateLimitDbAsync();
      db.run("DELETE FROM rate_limits WHERE identifier = ?", [key]);
      void saveDbSoon();
    } catch {}
  });
}
void (async () => {
  try {
    const db = await getRateLimitDbAsync();
    const res = db.exec(
      "SELECT identifier, count, reset_time, blocked_until, violations FROM rate_limits",
    ) as Array<{ values: unknown[][] }>;
    const rows = (res && res[0] && res[0].values) || [];
    const now = Date.now();
    for (const row of rows) {
      const key = String(row[0]);
      const entry: RateLimitEntry = { count: Number(row[1]) || 0, resetTime: Number(row[2]) || 0 };
      if (row[3] != null) entry.blockedUntil = Number(row[3]);
      const blockedFuture = entry.blockedUntil != null && now < entry.blockedUntil;
      if (now > entry.resetTime && !blockedFuture) {
        deletePersistedRateLimit(key);
        continue;
      }
      if (!rateLimitStore.has(key)) rateLimitStore.set(key, entry);
      const violations = Number(row[4]) || 0;
      if (violations > 0 && !violationCount.has(key)) violationCount.set(key, violations);
    }
  } catch {}
})();
export function checkRateLimit(
  identifier: string,
  config: Partial<RateLimitConfig> = {},
): { allowed: boolean; remaining: number; resetTime: number; retryAfter?: number } {
  if (process.env.RATE_LIMIT_ENABLED === "false") {
    return { allowed: true, remaining: 999, resetTime: Date.now() + 60000 };
  }

  warnIfNoRedis();

  const { windowMs, maxRequests, noBlock, persist } = { ...defaultConfig, ...config };
  const now = Date.now();
  const key = identifier;

  let entry = rateLimitStore.get(key);

  if (entry?.blockedUntil && now < entry.blockedUntil) {
    return {
      allowed: false,
      remaining: 0,
      resetTime: entry.blockedUntil,
      retryAfter: Math.ceil((entry.blockedUntil - now) / 1000),
    };
  }

  if (!entry || now > entry.resetTime) {
    if (entry && now > entry.resetTime) {
      violationCount.delete(key);
    }
    entry = {
      count: 0,
      resetTime: now + windowMs,
    };
  }

  entry.count++;
  rateLimitStore.set(key, entry);
  persistRateLimit(key, entry, persist);

  const allowed = entry.count <= maxRequests;
  const remaining = Math.max(0, maxRequests - entry.count);

  if (!allowed && !noBlock) {
    const violations = (violationCount.get(key) || 0) + 1;
    violationCount.set(key, violations);

    if (violations >= 3) {
      const blockDuration = Math.min(violations * 60 * 1000, 30 * 60 * 1000);
      entry.blockedUntil = now + blockDuration;
      rateLimitStore.set(key, entry);
      persistRateLimit(key, entry, persist);
    }
  }

  return {
    allowed,
    remaining,
    resetTime: entry.resetTime,
  };
}

export function peekRateLimit(
  identifier: string,
  config: Partial<RateLimitConfig> = {},
): { allowed: boolean; remaining: number; resetTime: number; retryAfter?: number } {
  if (process.env.RATE_LIMIT_ENABLED === "false") {
    return { allowed: true, remaining: 999, resetTime: Date.now() + 60000 };
  }
  const { windowMs, maxRequests } = { ...defaultConfig, ...config };
  const now = Date.now();
  const entry = rateLimitStore.get(identifier);
  if (entry?.blockedUntil && now < entry.blockedUntil) {
    return {
      allowed: false,
      remaining: 0,
      resetTime: entry.blockedUntil,
      retryAfter: Math.ceil((entry.blockedUntil - now) / 1000),
    };
  }
  if (!entry || now > entry.resetTime) {
    return { allowed: true, remaining: maxRequests, resetTime: now + windowMs };
  }
  const allowed = entry.count < maxRequests;
  return {
    allowed,
    remaining: Math.max(0, maxRequests - entry.count),
    resetTime: entry.resetTime,
    ...(allowed ? {} : { retryAfter: Math.max(1, Math.ceil((entry.resetTime - now) / 1000)) }),
  };
}

export function resetRateLimit(identifier: string): void {
  rateLimitStore.delete(identifier);
  violationCount.delete(identifier);
  deletePersistedRateLimit(identifier);
}

const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    const expireTime = entry.blockedUntil
      ? Math.max(entry.resetTime, entry.blockedUntil)
      : entry.resetTime;
    if (now > expireTime) {
      rateLimitStore.delete(key);
      violationCount.delete(key);
    }
  }
  try {
    const nowAtCleanup = now;
    rlWriteChain = rlWriteChain.then(async () => {
      try {
        const db = await getRateLimitDbAsync();
        db.run(
          "DELETE FROM rate_limits WHERE reset_time < ? AND (blocked_until IS NULL OR blocked_until < ?)",
          [nowAtCleanup, nowAtCleanup],
        );
        for (const [k, e] of rateLimitStore) {
          db.run(
            "INSERT OR REPLACE INTO rate_limits (identifier, count, reset_time, blocked_until, violations) VALUES (?, ?, ?, ?, ?)",
            [k, e.count, e.resetTime, e.blockedUntil ?? null, violationCount.get(k) || 0],
          );
        }
        void saveDbSoon();
      } catch {}
    });
  } catch {}
}, 60 * 1000);
if (typeof cleanupInterval.unref === "function") cleanupInterval.unref();

if (typeof process !== "undefined") {
  process.on("beforeExit", () => {
    clearInterval(cleanupInterval);
  });
}

export const rateLimitPresets = {
  auth: { windowMs: 5 * 60 * 1000, maxRequests: 20 },
  post: { windowMs: 60 * 1000, maxRequests: 10 },
  engagement: { windowMs: 60 * 1000, maxRequests: 30 },
  search: { windowMs: 60 * 1000, maxRequests: 30 },
  api: { windowMs: 60 * 1000, maxRequests: 100 },
};
