import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

// フォルダ一覧取得
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();
    const result = db.exec(
      `SELECT 
        f.id, f.name, f.created_at,
        (SELECT COUNT(*) FROM bookmarks WHERE folder_id = f.id) as bookmark_count
       FROM bookmark_folders f
       WHERE f.user_id = ?
       ORDER BY f.created_at DESC`,
      [parseInt(userId)]
    );

    const folders = result.length > 0
      ? result[0].values.map((row) => ({
          id: row[0],
          name: row[1],
          created_at: row[2],
          bookmark_count: row[3],
        }))
      : [];

    return NextResponse.json(folders);
  } catch (error) {
    console.error("Get bookmark folders error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// フォルダ作成
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId, name } = body;

    if (!userId || !name) {
      return NextResponse.json({ error: "userId and name are required" }, { status: 400 });
    }

    const db = await getDb();

    // 同名フォルダのチェック
    const existingResult = db.exec(
      "SELECT id FROM bookmark_folders WHERE user_id = ? AND name = ?",
      [userId, name]
    );

    if (existingResult.length > 0 && existingResult[0].values.length > 0) {
      return NextResponse.json({ error: "同じ名前のフォルダが既に存在します" }, { status: 400 });
    }

    db.run(
      "INSERT INTO bookmark_folders (user_id, name) VALUES (?, ?)",
      [userId, name.trim()]
    );

    const newFolderResult = db.exec("SELECT MAX(id) FROM bookmark_folders");
    const folderId = newFolderResult[0]?.values[0]?.[0] as number;

    await saveDb();

    return NextResponse.json({
      id: folderId,
      name: name.trim(),
      bookmark_count: 0,
    });
  } catch (error) {
    console.error("Create bookmark folder error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// フォルダ削除
export async function DELETE(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId, folderId } = body;

    if (!userId || !folderId) {
      return NextResponse.json({ error: "userId and folderId are required" }, { status: 400 });
    }

    const db = await getDb();

    // フォルダの所有者確認
    const folderResult = db.exec(
      "SELECT id FROM bookmark_folders WHERE id = ? AND user_id = ?",
      [folderId, userId]
    );

    if (folderResult.length === 0 || folderResult[0].values.length === 0) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

    // フォルダ内のブックマークをフォルダなしに移動
    db.run("UPDATE bookmarks SET folder_id = NULL WHERE folder_id = ?", [folderId]);

    // フォルダを削除
    db.run("DELETE FROM bookmark_folders WHERE id = ?", [folderId]);

    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete bookmark folder error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// フォルダ名変更
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId, folderId, name } = body;

    if (!userId || !folderId || !name) {
      return NextResponse.json({ error: "userId, folderId and name are required" }, { status: 400 });
    }

    const db = await getDb();

    // フォルダの所有者確認
    const folderResult = db.exec(
      "SELECT id FROM bookmark_folders WHERE id = ? AND user_id = ?",
      [folderId, userId]
    );

    if (folderResult.length === 0 || folderResult[0].values.length === 0) {
      return NextResponse.json({ error: "Folder not found" }, { status: 404 });
    }

    db.run("UPDATE bookmark_folders SET name = ? WHERE id = ?", [name.trim(), folderId]);

    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update bookmark folder error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
