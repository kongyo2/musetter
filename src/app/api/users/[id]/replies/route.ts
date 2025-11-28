import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const userId = parseInt(id);

    const db = await getDb();

    // ユーザーの返信を取得（親投稿の情報も含む）
    const result = db.exec(`
      SELECT 
        c.id,
        c.post_id,
        c.user_id,
        c.content,
        c.created_at,
        c.likes_count,
        c.retweets_count,
        c.views_count,
        u.username,
        u.display_name,
        u.avatar_url,
        p.id as parent_id,
        p.user_id as parent_user_id,
        p.content as parent_content,
        p.image_url as parent_image_url,
        p.created_at as parent_created_at,
        p.likes_count as parent_likes_count,
        p.comments_count as parent_comments_count,
        p.views_count as parent_views_count,
        p.retweets_count as parent_retweets_count,
        pu.username as parent_username,
        pu.display_name as parent_display_name,
        pu.avatar_url as parent_avatar_url
      FROM comments c
      JOIN users u ON c.user_id = u.id
      JOIN posts p ON c.post_id = p.id
      JOIN users pu ON p.user_id = pu.id
      WHERE c.user_id = ?
      ORDER BY c.created_at DESC
    `, [userId]);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const replies = result[0].values.map((row: unknown[]) => {
      const obj: Record<string, unknown> = {};
      columns.forEach((col: string, idx: number) => {
        obj[col] = row[idx];
      });

      return {
        id: obj.id,
        post_id: obj.post_id,
        user_id: obj.user_id,
        content: obj.content,
        created_at: obj.created_at,
        likes_count: obj.likes_count || 0,
        retweets_count: obj.retweets_count || 0,
        views_count: obj.views_count || 0,
        username: obj.username,
        display_name: obj.display_name,
        avatar_url: obj.avatar_url,
        parent_post: {
          id: obj.parent_id,
          user_id: obj.parent_user_id,
          content: obj.parent_content,
          image_url: obj.parent_image_url,
          created_at: obj.parent_created_at,
          likes_count: obj.parent_likes_count || 0,
          comments_count: obj.parent_comments_count || 0,
          views_count: obj.parent_views_count || 0,
          retweets_count: obj.parent_retweets_count || 0,
          username: obj.parent_username,
          display_name: obj.parent_display_name,
          avatar_url: obj.parent_avatar_url,
        },
      };
    });

    return NextResponse.json(replies);
  } catch (error) {
    console.error("Get user replies error:", error);
    return NextResponse.json({ error: "Failed to get replies" }, { status: 500 });
  }
}
