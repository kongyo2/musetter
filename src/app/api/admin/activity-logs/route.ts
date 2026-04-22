import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

// 管理者認証チェック
function verifyAdmin(request: NextRequest): boolean {
  const token = request.headers.get("X-Admin-Token");
  if (!token) return false;
  
  try {
    const decoded = atob(token);
    const [id, password] = decoded.split(":");
    return id === process.env.ADMIN_DASHBOARD_ID && password === process.env.ADMIN_DASHBOARD_PASSWORD;
  } catch {
    return false;
  }
}

// アクティビティログテーブル作成
async function ensureTable() {
  const db = await getDb();
  db.run(`
    CREATE TABLE IF NOT EXISTS admin_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id INTEGER,
      details TEXT,
      admin_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await saveDb();
}

// ログ記録用のヘルパー関数
export async function logAdminActivity(
  action: string,
  targetType?: string,
  targetId?: number,
  details?: string,
  adminId?: string
) {
  await ensureTable();
  const db = await getDb();
  db.run(
    `INSERT INTO admin_activity_logs (action, target_type, target_id, details, admin_id) VALUES (?, ?, ?, ?, ?)`,
    [action, targetType || null, targetId || null, details || null, adminId || "admin"]
  );
  await saveDb();
}

// アクティビティログ一覧取得
export async function GET(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureTable();
    const db = await getDb();
    const { searchParams } = new URL(request.url);
    const limit = parseInt(searchParams.get("limit") || "100");
    const offset = parseInt(searchParams.get("offset") || "0");
    const action = searchParams.get("action");

    let query = `SELECT * FROM admin_activity_logs`;
    const params: (string | number)[] = [];

    if (action) {
      query += ` WHERE action LIKE ?`;
      params.push(`%${action}%`);
    }

    query += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const result = db.exec(query, params);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const logs = result[0].values.map((row) => ({
      id: row[0],
      action: row[1],
      target_type: row[2],
      target_id: row[3],
      details: row[4],
      admin_id: row[5],
      created_at: row[6],
    }));

    return NextResponse.json(logs);
  } catch (error) {
    console.error("Get activity logs error:", error);
    return NextResponse.json({ error: "Failed to get logs" }, { status: 500 });
  }
}

// ログ削除（古いログのクリーンアップ）
export async function DELETE(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureTable();
    const db = await getDb();
    const { searchParams } = new URL(request.url);
    const days = parseInt(searchParams.get("days") || "30");

    db.run(
      `DELETE FROM admin_activity_logs WHERE created_at < datetime('now', '-' || ? || ' days')`,
      [days]
    );
    await saveDb();

    await logAdminActivity("LOGS_CLEANUP", "logs", undefined, `${days}日以前のログを削除`);

    return NextResponse.json({ success: true, message: `${days}日以前のログを削除しました` });
  } catch (error) {
    console.error("Delete logs error:", error);
    return NextResponse.json({ error: "Failed to delete logs" }, { status: 500 });
  }
}
