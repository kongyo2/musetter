import { NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

export async function POST() {
  try {
    const db = await getDb();

    // フォローテーブルを作成
    db.run(`
      CREATE TABLE IF NOT EXISTS follows (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        follower_id INTEGER NOT NULL,
        following_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(follower_id, following_id),
        FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // インデックスを作成
    try {
      db.run("CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows(follower_id)");
      db.run("CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id)");
    } catch {
      // インデックスが既に存在する場合は無視
    }

    await saveDb();

    return NextResponse.json({ 
      success: true, 
      message: "Follows table created successfully" 
    });
  } catch (error) {
    console.error("Migration error:", error);
    return NextResponse.json(
      { error: "Migration failed", details: String(error) },
      { status: 500 }
    );
  }
}
