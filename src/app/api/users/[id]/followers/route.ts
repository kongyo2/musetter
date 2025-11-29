import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const userId = parseInt(id);
    const currentUserId = request.nextUrl.searchParams.get("currentUserId");

    const db = await getDb();

    const result = db.exec(`
      SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio
      FROM follows f
      JOIN users u ON f.follower_id = u.id
      WHERE f.following_id = ?
      ORDER BY f.created_at DESC
    `, [userId]);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    // プロフィール主がフォローしているユーザーを取得（相互判定用）
    const profileFollowingResult = db.exec(
      "SELECT following_id FROM follows WHERE follower_id = ?",
      [userId]
    );
    const profileFollowingIds = new Set(
      profileFollowingResult.length > 0 ? profileFollowingResult[0].values.map((v) => v[0]) : []
    );

    const followers = result[0].values.map((row) => ({
      id: row[0],
      username: row[1],
      display_name: row[2],
      avatar_url: row[3],
      bio: row[4],
      isMutual: profileFollowingIds.has(row[0]), // 相互フォローかどうか
    }));

    // 現在のユーザーがフォローしているか確認
    if (currentUserId) {
      const followingResult = db.exec(
        "SELECT following_id FROM follows WHERE follower_id = ?",
        [parseInt(currentUserId)]
      );
      const followingIds = new Set(
        followingResult.length > 0 ? followingResult[0].values.map((v) => v[0]) : []
      );

      followers.forEach((user: any) => {
        user.isFollowing = followingIds.has(user.id);
      });
    }

    return NextResponse.json(followers);
  } catch (error) {
    console.error("Get followers error:", error);
    return NextResponse.json({ error: "Failed to get followers" }, { status: 500 });
  }
}
