import { getDb, saveDb } from "./db";

export interface Session {
  id: number;
  user_id: number;
  refresh_token: string;
  device_info: string | null;
  ip_address: string | null;
  user_agent: string | null;
  expires_at: string;
  created_at: string;
  last_used_at: string;
}

// セッションテーブルの初期化（db.tsで呼び出す）
export async function initSessionTable() {
  const db = await getDb();
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      refresh_token TEXT NOT NULL UNIQUE,
      device_info TEXT,
      ip_address TEXT,
      user_agent TEXT,
      expires_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_used_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)");
    db.run("CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(refresh_token)");
  } catch {
    // インデックスが既に存在する場合は無視
  }
}

export async function createSession(
  userId: number,
  refreshToken: string,
  deviceInfo?: string,
  ipAddress?: string,
  userAgent?: string
): Promise<number> {
  const db = await getDb();
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7); // 7日後

  db.run(
    `INSERT INTO sessions (user_id, refresh_token, device_info, ip_address, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, refreshToken, deviceInfo || null, ipAddress || null, userAgent || null, expiresAt.toISOString()]
  );
  await saveDb();

  const result = db.exec("SELECT last_insert_rowid() as id");
  return result[0]?.values[0]?.[0] as number;
}

export async function getSessionByToken(refreshToken: string): Promise<Session | null> {
  const db = await getDb();
  const result = db.exec("SELECT * FROM sessions WHERE refresh_token = ?", [refreshToken]);
  
  if (result.length === 0 || result[0].values.length === 0) return null;
  
  const columns = result[0].columns;
  const row = result[0].values[0];
  const session: Record<string, unknown> = {};
  columns.forEach((col, idx) => {
    session[col] = row[idx];
  });
  return session as unknown as Session;
}

export async function getUserSessions(userId: number): Promise<Session[]> {
  const db = await getDb();
  const result = db.exec(
    "SELECT * FROM sessions WHERE user_id = ? AND expires_at > datetime('now') ORDER BY last_used_at DESC",
    [userId]
  );
  
  if (result.length === 0) return [];
  
  const columns = result[0].columns;
  return result[0].values.map((row) => {
    const session: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      session[col] = row[idx];
    });
    return session as unknown as Session;
  });
}

export async function updateSessionLastUsed(sessionId: number): Promise<void> {
  const db = await getDb();
  db.run("UPDATE sessions SET last_used_at = datetime('now') WHERE id = ?", [sessionId]);
  await saveDb();
}

export async function deleteSession(refreshToken: string): Promise<void> {
  const db = await getDb();
  db.run("DELETE FROM sessions WHERE refresh_token = ?", [refreshToken]);
  await saveDb();
}

export async function deleteUserSession(userId: number, sessionId: number): Promise<void> {
  const db = await getDb();
  db.run("DELETE FROM sessions WHERE id = ? AND user_id = ?", [sessionId, userId]);
  await saveDb();
}

export async function deleteAllUserSessions(userId: number): Promise<void> {
  const db = await getDb();
  db.run("DELETE FROM sessions WHERE user_id = ?", [userId]);
  await saveDb();
}

export async function cleanExpiredSessions(): Promise<number> {
  const db = await getDb();
  const result = db.exec("SELECT COUNT(*) FROM sessions WHERE expires_at <= datetime('now')");
  const count = result[0]?.values[0]?.[0] as number || 0;
  
  db.run("DELETE FROM sessions WHERE expires_at <= datetime('now')");
  await saveDb();
  
  return count;
}
