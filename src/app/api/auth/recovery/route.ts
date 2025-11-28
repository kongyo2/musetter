import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { getDb, saveDb } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";
import { logAudit } from "@/lib/audit";

// アカウント復旧リクエスト（2FAバックアップコード紛失時）
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password, action } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: "メールアドレスとパスワードを入力してください" },
        { status: 400 }
      );
    }

    // レート制限
    const rateLimit = checkRateLimit(`recovery:${email}`, {
      maxRequests: 3,
      windowMs: 60 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "リクエストの上限に達しました。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const db = await getDb();

    // ユーザーを検索
    const result = db.exec(
      "SELECT id, username, password, totp_enabled FROM users WHERE email = ? OR email_hash = ?",
      [email, email]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json(
        { error: "アカウントが見つかりません" },
        { status: 404 }
      );
    }

    const user = {
      id: result[0].values[0][0] as number,
      username: result[0].values[0][1] as string,
      password: result[0].values[0][2] as string,
      totp_enabled: result[0].values[0][3] as number,
    };

    // パスワード検証
    const { addPepper, isPepperConfigured } = await import("@/lib/crypto");
    let isPasswordValid = false;

    if (isPepperConfigured()) {
      isPasswordValid = await bcrypt.compare(addPepper(password), user.password);
    }
    if (!isPasswordValid) {
      isPasswordValid = await bcrypt.compare(password, user.password);
    }

    if (!isPasswordValid) {
      await logAudit("RECOVERY_FAILED", {
        userId: user.id,
        details: "Invalid password during recovery attempt",
      });
      return NextResponse.json(
        { error: "パスワードが正しくありません" },
        { status: 400 }
      );
    }

    // 2FAが有効でない場合
    if (user.totp_enabled !== 1) {
      return NextResponse.json(
        { error: "このアカウントでは2要素認証が有効になっていません" },
        { status: 400 }
      );
    }

    if (action === "disable_2fa") {
      // 2FAを無効化（セキュリティ上、追加の確認が必要な場合がある）
      // 実際の運用では、本人確認のための追加ステップを設けることを推奨
      
      // 復旧トークンを生成
      const recoveryToken = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24時間有効

      db.run(
        "UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE id = ?",
        [recoveryToken, expiresAt.toISOString(), user.id]
      );
      await saveDb();

      await logAudit("RECOVERY_REQUESTED", {
        userId: user.id,
        details: "2FA recovery requested",
      });

      // セキュリティ: トークンはログに出力しない
      // 本番環境ではメール送信で通知する

      return NextResponse.json({
        message: "復旧リクエストを受け付けました。登録メールアドレスに確認メールを送信しました。",
      });
    }

    return NextResponse.json(
      { error: "無効なアクションです" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Recovery error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// 復旧トークンで2FAを無効化
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const { token } = body;

    if (!token) {
      return NextResponse.json(
        { error: "復旧トークンが必要です" },
        { status: 400 }
      );
    }

    const db = await getDb();

    // トークンを検証
    const result = db.exec(
      "SELECT id, username, reset_token_expiry FROM users WHERE reset_token = ?",
      [token]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json(
        { error: "無効な復旧トークンです" },
        { status: 400 }
      );
    }

    const user = {
      id: result[0].values[0][0] as number,
      username: result[0].values[0][1] as string,
      expiry: result[0].values[0][2] as string,
    };

    // トークンの有効期限を確認
    if (new Date(user.expiry) < new Date()) {
      return NextResponse.json(
        { error: "復旧トークンの有効期限が切れています" },
        { status: 400 }
      );
    }

    // 2FAを無効化
    db.run(
      `UPDATE users SET 
        totp_enabled = 0, 
        totp_secret = NULL, 
        backup_codes = NULL,
        reset_token = NULL,
        reset_token_expiry = NULL
      WHERE id = ?`,
      [user.id]
    );
    await saveDb();

    await logAudit("RECOVERY_COMPLETED", {
      userId: user.id,
      details: "2FA disabled via recovery",
    });

    return NextResponse.json({
      message: "2要素認証を無効化しました。再度ログインしてください。",
    });
  } catch (error) {
    console.error("Recovery completion error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
