import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { hashEmail } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/rateLimit";
import crypto from "crypto";

// パスワードリセットトークンを生成
export async function POST(request: NextRequest) {
  try {
    // レート制限（15分に3回まで）
    const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
    const rateLimit = checkRateLimit(`reset-password:${clientIp}`, { windowMs: 15 * 60 * 1000, maxRequests: 3 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "リクエストが多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { email } = await request.json();

    if (!email) {
      return NextResponse.json({ error: "メールアドレスを入力してください" }, { status: 400 });
    }

    const db = await getDb();
    const emailHash = hashEmail(email);

    // ユーザーを検索（ハッシュまたは平文）
    let result = db.exec("SELECT id, username FROM users WHERE email_hash = ?", [emailHash]);
    if (result.length === 0 || result[0].values.length === 0) {
      result = db.exec("SELECT id, username FROM users WHERE email = ?", [email]);
    }

    if (result.length === 0 || result[0].values.length === 0) {
      // セキュリティのため、ユーザーが存在しなくても成功を返す
      return NextResponse.json({ 
        message: "パスワードリセットのメールを送信しました（登録されている場合）" 
      });
    }

    const userId = result[0].values[0][0] as number;

    // リセットトークンを生成
    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1時間有効

    // トークンをDBに保存
    db.run(
      "UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE id = ?",
      [resetToken, resetTokenExpiry, userId]
    );

    await saveDb();

    // メール送信処理
    // 本番環境ではメールサービスを使用してトークンを送信
    // セキュリティ上の理由からトークンはログに出力しない
    // 開発環境でもトークンをログに出力しない（セキュリティベストプラクティス）
    // 開発時はDBを直接確認するか、メール送信をモックする

    // TODO: 本番環境ではメール送信を実装
    // await sendPasswordResetEmail(email, resetToken);

    return NextResponse.json({ 
      message: "パスワードリセットのメールを送信しました"
      // セキュリティ上の理由からトークンはレスポンスに含めない
    });
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      console.error("Password reset (POST) error occurred");
    } else {
      console.error("Password reset (POST) error:", error);
    }
    return NextResponse.json({ error: "パスワードリセット中にエラーが発生しました" }, { status: 500 });
  }
}

// パスワードをリセット
export async function PUT(request: NextRequest) {
  try {
    // レート制限（トークンベースのリセットは15分に5回まで）
    const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
    const rateLimit = checkRateLimit(`reset-password-put:${clientIp}`, { windowMs: 15 * 60 * 1000, maxRequests: 5 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "リクエストが多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { token, newPassword } = await request.json();

    if (!token || !newPassword) {
      return NextResponse.json({ error: "必要な情報が不足しています" }, { status: 400 });
    }

    // パスワード強度チェック（強化版）
    const { validatePasswordRequirements } = await import("@/lib/passwordStrength");
    const passwordValidation = validatePasswordRequirements(newPassword);
    if (!passwordValidation.valid) {
      return NextResponse.json({ error: passwordValidation.errors[0] }, { status: 400 });
    }

    const db = await getDb();

    // トークンでユーザーを検索
    const result = db.exec(
      "SELECT id FROM users WHERE reset_token = ? AND reset_token_expiry > datetime('now')",
      [token]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "無効または期限切れのトークンです" }, { status: 400 });
    }

    const userId = result[0].values[0][0] as number;

    // bcryptでパスワードをハッシュ化（Pepper付き）
    const bcrypt = await import("bcryptjs");
    const { addPepper, isPepperConfigured } = await import("@/lib/crypto");
    const passwordToHash = isPepperConfigured() ? addPepper(newPassword) : newPassword;
    const hashedPassword = await bcrypt.hash(passwordToHash, 12);

    // パスワードを更新し、トークンをクリア
    db.run(
      "UPDATE users SET password = ?, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?",
      [hashedPassword, userId]
    );

    await saveDb();

    return NextResponse.json({ message: "パスワードを更新しました" });
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      console.error("Password reset (PUT) error occurred");
    } else {
      console.error("Password reset (PUT) error:", error);
    }
    return NextResponse.json({ error: "パスワードリセット中にエラーが発生しました" }, { status: 500 });
  }
}
