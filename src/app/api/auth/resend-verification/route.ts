import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getDb, saveDb } from "@/lib/db";
import { sendVerificationEmail } from "@/lib/email";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email } = body;

    if (!email || typeof email !== "string") {
      return NextResponse.json(
        { error: "メールアドレスを入力してください" },
        { status: 400 }
      );
    }

    // レート制限（1時間に3回まで）
    const rateLimit = checkRateLimit(`resend:${email}`, {
      maxRequests: 3,
      windowMs: 60 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "再送信の上限に達しました。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const db = await getDb();

    // ユーザーを検索
    const result = db.exec(
      "SELECT id, username, email_verified FROM users WHERE email = ? OR email_hash = ?",
      [email, email]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      // セキュリティのため、ユーザーが存在しない場合も成功を返す
      return NextResponse.json({
        message: "確認メールを送信しました（登録済みの場合）",
      });
    }

    const user = {
      id: result[0].values[0][0] as number,
      username: result[0].values[0][1] as string,
      email_verified: result[0].values[0][2] as number,
    };

    // 既に確認済みの場合
    if (user.email_verified === 1) {
      return NextResponse.json(
        { error: "このメールアドレスは既に確認済みです" },
        { status: 400 }
      );
    }

    // 新しい確認トークンを生成
    const verificationToken = crypto.randomBytes(32).toString("hex");

    // トークンを更新
    db.run("UPDATE users SET verification_token = ? WHERE id = ?", [
      verificationToken,
      user.id,
    ]);
    await saveDb();

    // 確認URLを生成（環境変数のベースURLを優先）
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin;
    const verificationUrl = `${baseUrl}/api/auth/verify?token=${verificationToken}`;

    // メール送信
    if (process.env.RESEND_API_KEY && process.env.RESEND_API_KEY !== "your_resend_api_key_here") {
      const emailResult = await sendVerificationEmail(email, verificationUrl, user.username);
      if (!emailResult.success) {
        console.error("Failed to send verification email:", emailResult.error);
      }
    }

    console.log("Resend verification URL:", verificationUrl);

    return NextResponse.json({
      message: "確認メールを再送信しました",
    });
  } catch (error) {
    console.error("Resend verification error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
