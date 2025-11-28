import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// ユーザー検索（メンション自動補完用）
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q");
  const limit = parseInt(searchParams.get("limit") || "5");

  if (!query || query.length < 1) {
    return NextResponse.json([]);
  }

  try {
    const db = await getDb();
    const searchTerm = `%${query.toLowerCase()}%`;

    const result = db.exec(
      `SELECT id, username, display_name, avatar_url
       FROM users
       WHERE LOWER(username) LIKE ? OR LOWER(display_name) LIKE ?
       ORDER BY 
         CASE 
           WHEN LOWER(username) = ? THEN 0
           WHEN LOWER(username) LIKE ? THEN 1
           ELSE 2
         END,
         username
       LIMIT ?`,
      [searchTerm, searchTerm, query.toLowerCase(), `${query.toLowerCase()}%`, limit]
    );

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const users = result[0].values.map((row) => ({
      id: row[0] as number,
      username: row[1] as string,
      display_name: row[2] as string,
      avatar_url: row[3] as string | null,
    }));

    return NextResponse.json(users);
  } catch (error) {
    console.error("User search error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
