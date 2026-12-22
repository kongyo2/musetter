import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { parseStrictId } from "@/lib/queryParams";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = parseStrictId(id);

    if (postId === null) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const { getPostVisibility } = await import("@/lib/privacy");
    const visibility = await getPostVisibility(request, postId);
    if (!visibility.exists || !visibility.visible) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const db = await getDb();

    const postResult = db.exec(
      "SELECT content, created_at FROM posts WHERE id = ?",
      [postId]
    );

    if (postResult.length === 0 || postResult[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const historyResult = db.exec(
      `SELECT id, content, edited_at 
       FROM post_edit_history 
       WHERE post_id = ? 
       ORDER BY edited_at DESC`,
      [postId]
    );

    const history = historyResult.length > 0
      ? historyResult[0].values.map((row) => ({
          id: row[0],
          content: row[1],
          edited_at: row[2],
        }))
      : [];

    const currentContent = {
      content: postResult[0].values[0][0],
      created_at: postResult[0].values[0][1],
      isCurrent: true,
    };

    return NextResponse.json({
      current: currentContent,
      history,
      editCount: history.length,
    });
  } catch (error) {
    console.error("Get edit history error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
