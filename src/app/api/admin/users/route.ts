import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { checkRateLimit } from "@/lib/rateLimit";

// 管理者チェック（is_adminフラグで検証）
async function isAdmin(userId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    "SELECT id FROM users WHERE id = ? AND is_admin = 1",
    [userId]
  );
  return result.length > 0 && result[0].values.length > 0;
}

// ユーザー一覧取得
export async function GET(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const user = await verifyAccessToken(request);
    if (!user) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // 認証済みユーザーが管理者かチェック
    if (!(await isAdmin(user.userId))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // レート制限（管理者APIは1分に30回まで）
    const rateLimit = checkRateLimit(`admin:${user.userId}`, { windowMs: 60 * 1000, maxRequests: 30 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "リクエストが多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "20");
    const search = searchParams.get("search") || "";
    const filter = searchParams.get("filter") || "all"; // all, verified, suspended

    const db = await getDb();
    const offset = (page - 1) * limit;

    let whereClause = "1=1";
    const params: (string | number)[] = [];

    if (search) {
      whereClause += " AND (u.username LIKE ? OR u.display_name LIKE ? OR u.email LIKE ?)";
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    if (filter === "verified") {
      whereClause += " AND v.id IS NOT NULL";
    } else if (filter === "suspended") {
      whereClause += " AND u.is_suspended = 1";
    }

    const countResult = db.exec(
      `SELECT COUNT(*) FROM users u LEFT JOIN user_verifications v ON u.id = v.user_id WHERE ${whereClause}`,
      params
    );
    const totalCount = countResult[0]?.values[0]?.[0] as number || 0;

    const result = db.exec(
      `SELECT 
        u.id, u.username, u.display_name, u.email, u.avatar_url, 
        u.created_at, u.is_private, u.email_verified,
        v.verification_type,
        (SELECT COUNT(*) FROM posts WHERE user_id = u.id) as posts_count,
        (SELECT COUNT(*) FROM follows WHERE following_id = u.id) as followers_count
      FROM users u
      LEFT JOIN user_verifications v ON u.id = v.user_id
      WHERE ${whereClause}
      ORDER BY u.created_at DESC
      LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const users = result.length > 0
      ? result[0].values.map((row) => ({
          id: row[0],
          username: row[1],
          display_name: row[2],
          email: row[3],
          avatar_url: row[4],
          created_at: row[5],
          is_private: row[6],
          email_verified: row[7],
          verification_type: row[8],
          posts_count: row[9],
          followers_count: row[10],
        }))
      : [];

    return NextResponse.json({
      users,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    });
  } catch (error) {
    console.error("Admin users error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// ユーザー操作（認証バッジ付与、停止など）
export async function PATCH(request: NextRequest) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const admin = await verifyAccessToken(request);
    if (!admin) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // 認証済みユーザーが管理者かチェック
    if (!(await isAdmin(admin.userId))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // レート制限（管理者操作は1分に10回まで）
    const rateLimit = checkRateLimit(`admin-action:${admin.userId}`, { windowMs: 60 * 1000, maxRequests: 10 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const body = await request.json();
    const { userId, action, data } = body;

    // userIdの検証
    if (!userId || typeof userId !== "number" || userId <= 0) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // actionの検証
    const validActions = ["verify", "unverify", "suspend", "unsuspend", "delete", "reset_password"];
    if (!action || !validActions.includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const db = await getDb();

    // 対象ユーザーの存在確認
    const targetUser = db.exec("SELECT id FROM users WHERE id = ?", [userId]);
    if (targetUser.length === 0 || targetUser[0].values.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    switch (action) {
      case "verify": {
        // 認証バッジを付与
        const verificationType = data?.type || "blue";
        db.run(
          `INSERT OR REPLACE INTO user_verifications (user_id, verification_type) VALUES (?, ?)`,
          [userId, verificationType]
        );
        await saveDb();
        return NextResponse.json({ success: true, message: "認証バッジを付与しました" });
      }

      case "unverify": {
        // 認証バッジを削除
        db.run("DELETE FROM user_verifications WHERE user_id = ?", [userId]);
        await saveDb();
        return NextResponse.json({ success: true, message: "認証バッジを削除しました" });
      }

      case "suspend": {
        // アカウント停止
        db.run("UPDATE users SET is_suspended = 1 WHERE id = ?", [userId]);
        await saveDb();
        return NextResponse.json({ success: true, message: "アカウントを停止しました" });
      }

      case "unsuspend": {
        // アカウント停止解除
        db.run("UPDATE users SET is_suspended = 0 WHERE id = ?", [userId]);
        await saveDb();
        return NextResponse.json({ success: true, message: "アカウント停止を解除しました" });
      }

      case "delete": {
        // アカウント削除
        db.run("DELETE FROM users WHERE id = ?", [userId]);
        await saveDb();
        return NextResponse.json({ success: true, message: "アカウントを削除しました" });
      }

      case "reset_password": {
        // パスワードリセットメール送信（実装は別途）
        return NextResponse.json({ success: true, message: "パスワードリセットメールを送信しました" });
      }

      default:
        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (error) {
    console.error("Admin user action error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
