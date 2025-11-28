import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import {
  getUserByEmailForAuth,
  getUserByUsernameForAuth,
} from "@/lib/models/user";
import { addPepper, isPepperConfigured } from "@/lib/crypto";
import { logAudit, detectSuspiciousActivity } from "@/lib/audit";
import { generateTokenPair, generateCSRFToken } from "@/lib/jwt";
import { createSession } from "@/lib/session";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";

// リクエストからIPアドレスを取得（安全な方法）
import { getClientIp } from "@/lib/middleware/auth";

export async function POST(request: NextRequest) {
  const ipAddress = getClientIp(request);
  const userAgent = request.headers.get("user-agent") || "unknown";

  try {
    // IPベースのレート制限
    const rateLimit = checkRateLimit(`signin:${ipAddress}`, rateLimitPresets.auth);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "ログイン試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const body = await request.json();
    const { email, password } = body;

    // 入力検証
    if (
      !email ||
      !password ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return NextResponse.json(
        { error: "メールアドレスとパスワードを入力してください" },
        { status: 400 }
      );
    }

    // メールまたはユーザー名で検索（認証用関数を使用）
    let user = await getUserByEmailForAuth(email);
    if (!user) {
      user = await getUserByUsernameForAuth(email);
    }

    if (!user) {
      // ログイン失敗を記録（ユーザーが見つからない場合）
      await logAudit("USER_LOGIN_FAILED", {
        ipAddress,
        userAgent,
        details: `Login failed: user not found for ${email.substring(0, 3)}***`,
      });

      return NextResponse.json(
        { error: "メールアドレスまたはパスワードが正しくありません" },
        { status: 400 }
      );
    }

    // 不審なアクティビティをチェック
    const isSuspicious = await detectSuspiciousActivity(user.id);
    if (isSuspicious) {
      await logAudit("USER_LOGIN_FAILED", {
        userId: user.id,
        ipAddress,
        userAgent,
        details: "Login blocked: too many failed attempts",
      });

      return NextResponse.json(
        {
          error:
            "ログイン試行回数が多すぎます。しばらく待ってから再試行してください。",
        },
        { status: 429 }
      );
    }

    // パスワードを検証（Pepper対応）
    // 新しいパスワード形式（Pepper付き）と古い形式の両方をチェック
    let isPasswordValid = false;

    if (isPepperConfigured()) {
      // Pepper付きで検証
      isPasswordValid = await bcrypt.compare(
        addPepper(password),
        user.password
      );
    }

    // Pepper付きで失敗した場合、Pepperなしでも試す（移行期間用）
    if (!isPasswordValid) {
      isPasswordValid = await bcrypt.compare(password, user.password);
    }

    if (!isPasswordValid) {
      // ログイン失敗を記録
      await logAudit("USER_LOGIN_FAILED", {
        userId: user.id,
        ipAddress,
        userAgent,
        details: "Login failed: invalid password",
      });

      return NextResponse.json(
        { error: "メールアドレスまたはパスワードが正しくありません" },
        { status: 400 }
      );
    }

    // メール確認チェック
    if (!user.email_verified) {
      return NextResponse.json(
        {
          error:
            "メールアドレスが確認されていません。確認メールをご確認ください。",
        },
        { status: 400 }
      );
    }

    // ログイン成功を記録
    await logAudit("USER_LOGIN", {
      userId: user.id,
      ipAddress,
      userAgent,
      details: "Login successful",
    });

    // ログイン履歴を記録
    try {
      const { getDb, saveDb } = await import("@/lib/db");
      const db = await getDb();
      db.run(
        "INSERT INTO login_history (user_id, ip_address, user_agent, success) VALUES (?, ?, ?, ?)",
        [user.id, ipAddress, userAgent, 1]
      );
      await saveDb();
    } catch (e) {
      console.error("Failed to record login history:", e);
    }

    // セッション固定攻撃対策: 同一IPからの古いセッションのみ削除
    // 全セッション削除は他デバイスからのログインを無効化してしまうため行わない
    try {
      const { getDb, saveDb } = await import("@/lib/db");
      const db = await getDb();
      db.run(
        "DELETE FROM sessions WHERE user_id = ? AND ip_address = ?",
        [user.id, ipAddress]
      );
      await saveDb();
    } catch (e) {
      console.error("Failed to clean old sessions:", e);
    }

    // JWTトークンを生成
    const { accessToken, refreshToken } = await generateTokenPair(user.id, user.username);

    // 新しいセッションを作成
    await createSession(
      user.id,
      refreshToken,
      undefined,
      ipAddress,
      userAgent
    );

    // CSRFトークンを生成
    const csrfToken = generateCSRFToken();

    // レスポンスを作成
    const response = NextResponse.json({
      data: {
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          display_name: user.display_name,
          email_verified: user.email_verified,
        },
        accessToken,
      },
    });

    // リフレッシュトークンをHttpOnly Cookieに設定
    response.cookies.set("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax", // strictだとリダイレクト時に送信されない場合がある
      maxAge: 7 * 24 * 60 * 60, // 7日
      path: "/",
    });

    // CSRFトークンをCookieに設定
    response.cookies.set("csrfToken", csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax", // strictだとPOSTリクエストで送信されない場合がある
      maxAge: 7 * 24 * 60 * 60,
      path: "/",
    });

    return response;
  } catch (error: unknown) {
    // 本番環境ではエラー詳細を隠す
    if (process.env.NODE_ENV === "production") {
      console.error("Signin error occurred");
    } else {
      console.error("Signin error:", error);
    }
    return NextResponse.json(
      { error: "認証処理中にエラーが発生しました" },
      { status: 500 }
    );
  }
}
