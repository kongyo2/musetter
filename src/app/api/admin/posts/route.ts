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

// 投稿一覧取得（検索・フィルター付き）
export async function GET(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const userId = searchParams.get("userId");
    const limit = parseInt(searchParams.get("limit") || "50");

    const db = await getDb();
    let query = `
      SELECT p.id, p.user_id, p.content, p.image_url, p.created_at,
             u.username, u.display_name, u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
    `;
    const params: (string | number)[] = [];

    if (search) {
      query += " WHERE p.content LIKE ?";
      params.push(`%${search}%`);
    } else if (userId) {
      query += " WHERE p.user_id = ?";
      params.push(parseInt(userId));
    }

    query += " ORDER BY p.created_at DESC LIMIT ?";
    params.push(limit);

    const result = db.exec(query, params);
    if (result.length === 0) return NextResponse.json([]);

    const posts = result[0].values.map((row) => ({
      id: row[0],
      user_id: row[1],
      content: row[2],
      image_url: row[3],
      created_at: row[4],
      username: row[5],
      display_name: row[6],
      avatar_url: row[7],
    }));

    return NextResponse.json(posts);
  } catch (error) {
    console.error("Get posts error:", error);
    return NextResponse.json({ error: "Failed to get posts" }, { status: 500 });
  }
}

// 投稿削除（単体・一括）
export async function DELETE(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const postId = searchParams.get("id");
    const userId = searchParams.get("userId");
    const deleteAll = searchParams.get("deleteAll");
    const contentPattern = searchParams.get("pattern");

    const db = await getDb();
    let deletedCount = 0;

    if (postId) {
      // 単体削除
      db.run("DELETE FROM posts WHERE id = ?", [parseInt(postId)]);
      deletedCount = db.getRowsModified();
    } else if (userId) {
      // ユーザーの全投稿削除
      db.run("DELETE FROM posts WHERE user_id = ?", [parseInt(userId)]);
      deletedCount = db.getRowsModified();
    } else if (contentPattern) {
      // パターンマッチで一括削除（スパム対策）
      db.run("DELETE FROM posts WHERE content LIKE ?", [`%${contentPattern}%`]);
      deletedCount = db.getRowsModified();
    } else if (deleteAll === "true") {
      // 全投稿削除（危険）
      db.run("DELETE FROM posts");
      deletedCount = db.getRowsModified();
    }

    await saveDb();
    return NextResponse.json({ success: true, deletedCount, message: `${deletedCount}件の投稿を削除しました` });
  } catch (error) {
    console.error("Delete posts error:", error);
    return NextResponse.json({ error: "Failed to delete posts" }, { status: 500 });
  }
}
