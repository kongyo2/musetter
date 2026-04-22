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

// アナウンス一覧取得
export async function GET(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await getDb();
    
    // テーブル作成
    db.run(`
      CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        type TEXT DEFAULT 'info',
        is_active INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    const result = db.exec("SELECT * FROM announcements ORDER BY created_at DESC");
    if (result.length === 0) return NextResponse.json([]);

    const announcements = result[0].values.map((row) => ({
      id: row[0],
      title: row[1],
      content: row[2],
      type: row[3],
      is_active: row[4],
      created_at: row[5],
    }));

    return NextResponse.json(announcements);
  } catch (error) {
    console.error("Get announcements error:", error);
    return NextResponse.json({ error: "Failed to get announcements" }, { status: 500 });
  }
}

// アナウンス作成
export async function POST(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { title, content, type } = await request.json();
    
    if (!title || !content) {
      return NextResponse.json({ error: "Title and content required" }, { status: 400 });
    }

    const db = await getDb();
    
    db.run(`
      CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        type TEXT DEFAULT 'info',
        is_active INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    db.run(
      "INSERT INTO announcements (title, content, type) VALUES (?, ?, ?)",
      [title, content, type || "info"]
    );
    
    await saveDb();
    return NextResponse.json({ success: true, message: "アナウンスを作成しました" });
  } catch (error) {
    console.error("Create announcement error:", error);
    return NextResponse.json({ error: "Failed to create announcement" }, { status: 500 });
  }
}

// アナウンス更新（有効/無効切り替え）
export async function PATCH(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id, is_active } = await request.json();
    
    const db = await getDb();
    db.run("UPDATE announcements SET is_active = ? WHERE id = ?", [is_active ? 1 : 0, id]);
    await saveDb();
    
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update announcement error:", error);
    return NextResponse.json({ error: "Failed to update announcement" }, { status: 500 });
  }
}

// アナウンス削除
export async function DELETE(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    
    if (!id) {
      return NextResponse.json({ error: "ID required" }, { status: 400 });
    }

    const db = await getDb();
    db.run("DELETE FROM announcements WHERE id = ?", [parseInt(id)]);
    await saveDb();
    
    return NextResponse.json({ success: true, message: "アナウンスを削除しました" });
  } catch (error) {
    console.error("Delete announcement error:", error);
    return NextResponse.json({ error: "Failed to delete announcement" }, { status: 500 });
  }
}
