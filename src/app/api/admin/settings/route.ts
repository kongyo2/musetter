import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

function verifyAdmin(request: NextRequest): boolean {
  const token = request.headers.get("X-Admin-Token");
  if (!token) return false;
  try {
    const decoded = atob(token);
    const [id, password] = decoded.split(":");
    return id === process.env.ADMIN_DASHBOARD_ID && password === process.env.ADMIN_DASHBOARD_PASSWORD;
  } catch { return false; }
}

// システム設定取得
export async function GET(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await getDb();
    
    // settings テーブルがなければ作成
    db.run(`
      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    const result = db.exec("SELECT key, value FROM system_settings");
    const settings: Record<string, string> = {};
    
    if (result.length > 0) {
      result[0].values.forEach((row) => {
        settings[row[0] as string] = row[1] as string;
      });
    }

    // デフォルト値を設定
    const defaults = {
      maintenance_mode: "false",
      registration_enabled: "true",
      max_post_length: "500",
      announcement: "",
      announcement_type: "info",
    };

    return NextResponse.json({ ...defaults, ...settings });
  } catch (error) {
    console.error("Get settings error:", error);
    return NextResponse.json({ error: "Failed to get settings" }, { status: 500 });
  }
}

// システム設定更新
export async function POST(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const settings = await request.json();
    const db = await getDb();

    // settings テーブルがなければ作成
    db.run(`
      CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);

    for (const [key, value] of Object.entries(settings)) {
      db.run(
        `INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))`,
        [key, String(value)]
      );
    }

    await saveDb();
    return NextResponse.json({ success: true, message: "設定を保存しました" });
  } catch (error) {
    console.error("Update settings error:", error);
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
