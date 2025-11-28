import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";

// リスト詳細取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const listId = parseInt(id);

    if (isNaN(listId) || listId <= 0) {
      return NextResponse.json({ error: "Invalid list ID" }, { status: 400 });
    }

    // 認証済みユーザーを取得（オプショナル）
    const authUser = await verifyAccessToken(request);

    const db = await getDb();

    const result = db.exec(
      `SELECT 
        l.id, l.name, l.description, l.is_private, l.cover_image_url, l.created_at,
        l.user_id, u.username, u.display_name, u.avatar_url,
        (SELECT COUNT(*) FROM list_members WHERE list_id = l.id) as member_count,
        (SELECT COUNT(*) FROM list_followers WHERE list_id = l.id) as follower_count
       FROM lists l
       JOIN users u ON l.user_id = u.id
       WHERE l.id = ?`,
      [listId]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    const row = result[0].values[0];
    const list = {
      id: row[0],
      name: row[1],
      description: row[2],
      is_private: row[3],
      cover_image_url: row[4],
      created_at: row[5],
      user_id: row[6],
      username: row[7],
      display_name: row[8],
      avatar_url: row[9],
      member_count: row[10],
      follower_count: row[11],
      isOwner: false,
      isFollowing: false,
    };

    // 非公開リストの場合、認証トークンで所有者を検証
    if (list.is_private) {
      if (!authUser || authUser.userId !== list.user_id) {
        return NextResponse.json({ error: "This list is private" }, { status: 403 });
      }
    }

    // ユーザーがログインしている場合、追加情報を取得
    if (authUser) {
      list.isOwner = authUser.userId === list.user_id;

      const followResult = db.exec(
        "SELECT id FROM list_followers WHERE list_id = ? AND user_id = ?",
        [listId, authUser.userId]
      );
      list.isFollowing = followResult.length > 0 && followResult[0].values.length > 0;
    }

    return NextResponse.json(list);
  } catch (error) {
    console.error("Get list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// リスト更新
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const listId = parseInt(id);
    const body = await request.json();
    const { userId, name, description, isPrivate, coverImageUrl } = body;

    if (isNaN(listId) || listId <= 0) {
      return NextResponse.json({ error: "Invalid list ID" }, { status: 400 });
    }

    // 認証済みユーザーと一致するか確認
    if (!userId || userId !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const db = await getDb();

    // リストの所有者確認
    const listResult = db.exec(
      "SELECT user_id FROM lists WHERE id = ?",
      [listId]
    );

    if (listResult.length === 0 || listResult[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    if (listResult[0].values[0][0] !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // 更新
    const updates: string[] = [];
    const values: (string | number | null)[] = [];

    if (name !== undefined) {
      updates.push("name = ?");
      values.push(name.trim());
    }
    if (description !== undefined) {
      updates.push("description = ?");
      values.push(description?.trim() || null);
    }
    if (isPrivate !== undefined) {
      updates.push("is_private = ?");
      values.push(isPrivate ? 1 : 0);
    }
    if (coverImageUrl !== undefined) {
      updates.push("cover_image_url = ?");
      values.push(coverImageUrl || null);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    values.push(listId);
    db.run(`UPDATE lists SET ${updates.join(", ")} WHERE id = ?`, values);

    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// リスト削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const listId = parseInt(id);
    const body = await request.json();
    const { userId } = body;

    if (isNaN(listId) || listId <= 0) {
      return NextResponse.json({ error: "Invalid list ID" }, { status: 400 });
    }

    // 認証済みユーザーと一致するか確認
    if (!userId || userId !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const db = await getDb();

    // リストの所有者確認
    const listResult = db.exec(
      "SELECT user_id FROM lists WHERE id = ?",
      [listId]
    );

    if (listResult.length === 0 || listResult[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    if (listResult[0].values[0][0] !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // 関連データを削除
    db.run("DELETE FROM list_members WHERE list_id = ?", [listId]);
    db.run("DELETE FROM list_followers WHERE list_id = ?", [listId]);
    db.run("DELETE FROM list_pins WHERE list_id = ?", [listId]);
    db.run("DELETE FROM lists WHERE id = ?", [listId]);

    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
