import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { addPepper, isPepperConfigured } from "@/lib/crypto";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";

export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWT認証
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { password } = await request.json();

    if (!password) {
      return NextResponse.json(
        { error: "パスワードが必要です" },
        { status: 400 }
      );
    }

    // 認証済みユーザーのIDを使用（リクエストのuserIdは無視）
    const userId = authUser.userId;

    const db = await getDb();
    const result = db.exec(
      "SELECT id, username, password, created_at FROM users WHERE id = ?",
      [userId]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json(
        { error: "ユーザーが見つかりません" },
        { status: 404 }
      );
    }

    const row = result[0].values[0];
    const user = {
      id: row[0] as number,
      username: row[1] as string,
      password: row[2] as string,
      created_at: row[3] as string,
    };

    // パスワードを検証（Pepper対応）
    let isPasswordValid = false;

    if (isPepperConfigured()) {
      isPasswordValid = await bcrypt.compare(
        addPepper(password),
        user.password
      );
    }

    // Pepper付きで失敗した場合、Pepperなしでも試す
    if (!isPasswordValid) {
      isPasswordValid = await bcrypt.compare(password, user.password);
    }

    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "パスワードが正しくありません" },
        { status: 401 }
      );
    }

    // メールアドレスは返さない
    return NextResponse.json({
      valid: true,
      user: {
        username: user.username,
        created_at: user.created_at,
      },
    });
  } catch (error) {
    console.error("Password verification error:", error);
    return NextResponse.json(
      { error: "エラーが発生しました" },
      { status: 500 }
    );
  }
}
