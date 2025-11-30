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

    // 現在のユーザーとの相互判定用
    let currentUserFollowingIds = new Set<number | string>();
    let currentUserFollowerIds = new Set<number | string>();
    
    if (currentUserId) {
      const parsedCurrentUserId = parseInt(currentUserId);
      
      // 現在のユーザーがフォローしているユーザー
      const followingResult = db.exec(
        "SELECT following_id FROM follows WHERE follower_id = ?",
        [parsedCurrentUserId]
      );
      currentUserFollowingIds = new Set(
        followingResult.length > 0 ? followingResult[0].values.map((v) => v[0] as number | string) : []
      );
      
      // 現在のユーザーをフォローしているユーザー
      const followerResult = db.exec(
        "SELECT follower_id FROM follows WHERE following_id = ?",
        [parsedCurrentUserId]
      );
      currentUserFollowerIds = new Set(
        followerResult.length > 0 ? followerResult[0].values.map((v) => v[0] as number | string) : []
      );
    }

    const followers = result[0].values.map((row) => ({
      id: row[0],
      username: row[1],
      display_name: row[2],
      avatar_url: row[3],
      bio: row[4],
      isFollowing: currentUserFollowingIds.has(row[0] as number | string),
      isMutual: currentUserFollowingIds.has(row[0] as number | string) && currentUserFollowerIds.has(row[0] as number | string),
    }));

    return NextResponse.json(followers);
  } catch (error) {
    console.error("Get followers error:", error);
    return NextResponse.json({ error: "Failed to get followers" }, { status: 500 });
  }
}
