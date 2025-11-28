import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";

// 下書き一覧を取得
export async function GET(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    // 認証済みユーザーと一致するか確認
    if (!userId || parseInt(userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const db = await getDb();
    const result = db.exec(
      "SELECT * FROM drafts WHERE user_id = ? ORDER BY updated_at DESC",
      [parseInt(userId)]
    );

    if (result.length === 0) return NextResponse.json([]);

    const columns = result[0].columns;
    const drafts = result[0].values.map((row) => {
      const draft: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        draft[col] = row[idx];
      });
      return draft;
    });

    return NextResponse.json(drafts);
  } catch (error) {
    console.error("Get drafts error:", error);
    return NextResponse.json({ error: "Failed to get drafts" }, { status: 500 });
  }
}

// 下書きを保存
export async function POST(request: NextRequest) {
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

    const { userId, content, imageUrl } = await request.json();

    // 認証済みユーザーと一致するか確認
    if (!userId || userId !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (!content?.trim()) {
      return NextResponse.json({ error: "content is required" }, { status: 400 });
    }

    const db = await getDb();

    db.run(
      "INSERT INTO drafts (user_id, content, image_url) VALUES (?, ?, ?)",
      [userId, content.trim(), imageUrl || null]
    );

    await saveDb();

    const result = db.exec("SELECT MAX(id) as id FROM drafts");
    const draftId = result[0]?.values[0]?.[0] as number;

    return NextResponse.json({ id: draftId, message: "Draft saved" });
  } catch (error) {
    console.error("Save draft error:", error);
    return NextResponse.json({ error: "Failed to save draft" }, { status: 500 });
  }
}

// 下書きを削除
export async function DELETE(request: NextRequest) {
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

    const { userId, draftId } = await request.json();

    // 認証済みユーザーと一致するか確認
    if (!userId || userId !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (!draftId) {
      return NextResponse.json({ error: "draftId is required" }, { status: 400 });
    }

    const db = await getDb();

    db.run(
      "DELETE FROM drafts WHERE id = ? AND user_id = ?",
      [draftId, userId]
    );

    await saveDb();

    return NextResponse.json({ message: "Draft deleted" });
  } catch (error) {
    console.error("Delete draft error:", error);
    return NextResponse.json({ error: "Failed to delete draft" }, { status: 500 });
  }
}
