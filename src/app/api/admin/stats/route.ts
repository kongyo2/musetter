import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// 管理者トークン検証
function verifyAdminToken(token: string): boolean {
  const validId = process.env.ADMIN_DASHBOARD_ID;
  const validPassword = process.env.ADMIN_DASHBOARD_PASSWORD;
  
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf-8');
    const [id, password] = decoded.split(':');
    return id === validId && password === validPassword;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  try {
    // 管理者トークンで認証
    const token = request.headers.get('X-Admin-Token');
    if (!token || !verifyAdminToken(token)) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const db = await getDb();

    // 総ユーザー数
    const usersResult = db.exec("SELECT COUNT(*) FROM users");
    const totalUsers = usersResult[0]?.values[0]?.[0] as number || 0;

    // 総投稿数
    const postsResult = db.exec("SELECT COUNT(*) FROM posts WHERE is_published = 1");
    const totalPosts = postsResult[0]?.values[0]?.[0] as number || 0;

    // 総報告数
    const reportsResult = db.exec("SELECT COUNT(*) FROM reports");
    const totalReports = reportsResult[0]?.values[0]?.[0] as number || 0;

    // 未処理の報告数
    const pendingResult = db.exec("SELECT COUNT(*) FROM reports WHERE status = 'pending'");
    const pendingReports = pendingResult[0]?.values[0]?.[0] as number || 0;

    // 24時間以内にアクティブなユーザー数（投稿またはログイン）
    const activeResult = db.exec(`
      SELECT COUNT(DISTINCT user_id) FROM (
        SELECT user_id FROM posts WHERE created_at > datetime('now', '-1 day')
        UNION
        SELECT user_id FROM login_history WHERE created_at > datetime('now', '-1 day')
      )
    `);
    const activeUsers24h = activeResult[0]?.values[0]?.[0] as number || 0;

    return NextResponse.json({
      totalUsers,
      totalPosts,
      totalReports,
      pendingReports,
      activeUsers24h,
    });
  } catch (error) {
    console.error("Admin stats error:", error);
    return NextResponse.json(
      { error: "Failed to fetch stats" },
      { status: 500 }
    );
  }
}
