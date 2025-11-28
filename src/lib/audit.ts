import { getDb, saveDb } from "./db";

export type AuditAction =
  | "USER_LOGIN"
  | "USER_LOGIN_FAILED"
  | "USER_LOGOUT"
  | "USER_LOGOUT_ALL"
  | "USER_SIGNUP"
  | "USER_EMAIL_VERIFIED"
  | "USER_PROFILE_UPDATE"
  | "PASSWORD_CHANGE"
  | "SENSITIVE_DATA_ACCESS"
  | "EMAIL_DECRYPTED"
  | "ADMIN_ACTION"
  | "2FA_SETUP_STARTED"
  | "2FA_ENABLED"
  | "2FA_DISABLED"
  | "RECOVERY_FAILED"
  | "RECOVERY_REQUESTED"
  | "RECOVERY_COMPLETED";

export interface AuditLogEntry {
  id: number;
  action: AuditAction;
  user_id: number | null;
  target_user_id: number | null;
  ip_address: string | null;
  user_agent: string | null;
  details: string | null;
  created_at: string;
}

// 監査ログを記録
export async function logAudit(
  action: AuditAction,
  options: {
    userId?: number | null;
    targetUserId?: number | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    details?: string | null;
  } = {}
): Promise<void> {
  try {
    const db = await getDb();

    db.run(
      `INSERT INTO audit_logs (action, user_id, target_user_id, ip_address, user_agent, details)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        action,
        options.userId ?? null,
        options.targetUserId ?? null,
        options.ipAddress ?? null,
        options.userAgent ?? null,
        options.details ?? null,
      ]
    );

    await saveDb();
  } catch (error) {
    // 監査ログの失敗でアプリケーションを止めない
    console.error("Failed to write audit log:", error);
  }
}

// 監査ログを取得（管理者用）
export async function getAuditLogs(
  options: {
    userId?: number;
    action?: AuditAction;
    limit?: number;
    offset?: number;
  } = {}
): Promise<AuditLogEntry[]> {
  const db = await getDb();

  let query = "SELECT * FROM audit_logs WHERE 1=1";
  const params: (string | number)[] = [];

  if (options.userId) {
    query += " AND (user_id = ? OR target_user_id = ?)";
    params.push(options.userId, options.userId);
  }

  if (options.action) {
    query += " AND action = ?";
    params.push(options.action);
  }

  query += " ORDER BY created_at DESC";

  if (options.limit) {
    query += " LIMIT ?";
    params.push(options.limit);
  }

  if (options.offset) {
    query += " OFFSET ?";
    params.push(options.offset);
  }

  const result = db.exec(query, params);

  if (result.length === 0) return [];

  const columns = result[0].columns;
  return result[0].values.map((row) => {
    const entry: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      entry[col] = row[idx];
    });
    return entry as unknown as AuditLogEntry;
  });
}

// 不審なアクティビティを検出
export async function detectSuspiciousActivity(
  userId: number
): Promise<boolean> {
  const db = await getDb();

  // 過去1時間のログイン失敗回数をチェック
  const result = db.exec(
    `SELECT COUNT(*) as count FROM audit_logs 
     WHERE user_id = ? 
     AND action = 'USER_LOGIN_FAILED' 
     AND created_at > datetime('now', '-1 hour')`,
    [userId]
  );

  const failedAttempts =
    result.length > 0 ? (result[0].values[0][0] as number) : 0;

  // 5回以上の失敗で不審とみなす
  return failedAttempts >= 5;
}
