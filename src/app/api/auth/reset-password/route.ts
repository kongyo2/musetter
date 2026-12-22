import crypto from "crypto";

import { NextRequest, NextResponse } from "next/server";

import { hashEmail } from "@/lib/crypto";
import { getDb, saveDb } from "@/lib/db";
import { sendPasswordResetEmail, isMailConfigured } from "@/lib/email";
import { getClientIp } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { checkRateLimit } from "@/lib/rateLimit";
import { deleteAllUserSessions } from "@/lib/session";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { hashOpaqueToken } from "@/lib/tokenHash";

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit(`reset-password:${clientIp}`, {
      windowMs: 15 * 60 * 1000,
      maxRequests: 3,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "リクエストが多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 },
      );
    }

    const { email } = await readJsonSafe(request);

    if (typeof email !== "string" || !email) {
      return NextResponse.json({ error: "メールアドレスを入力してください" }, { status: 400 });
    }

    const db = await getDb();
    const emailHash = hashEmail(email);

    const emailRateLimit = checkRateLimit("reset-password-email:" + emailHash, {
      windowMs: 60 * 60 * 1000,
      maxRequests: 3,
    });
    if (!emailRateLimit.allowed) {
      return NextResponse.json(
        {
          error:
            "このメールアドレスへの送信回数が上限に達しました。しばらく待ってから再試行してください。",
        },
        { status: 429 },
      );
    }

    let result = db.exec(
      "SELECT id, username FROM users WHERE email_hash = ? AND email_verified = 1",
      [emailHash],
    );
    if (result.length === 0 || result[0].values.length === 0) {
      result = db.exec("SELECT id, username FROM users WHERE email = ? AND email_verified = 1", [
        email,
      ]);
    }

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({
        message: "パスワードリセットのメールを送信しました",
      });
    }

    const userId = result[0].values[0][0] as number;

    const resetToken = "pwr_" + crypto.randomBytes(32).toString("hex");
    const resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    db.run("UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE id = ?", [
      hashOpaqueToken(resetToken),
      resetTokenExpiry,
      userId,
    ]);

    await saveDb();

    const resetUrl = `${getSiteBaseUrl(request)}/i/flow/reset-password?token=${resetToken}`;
    if (isMailConfigured()) {
      const username = (result[0].values[0][1] as string) || "";
      const emailResult = await sendPasswordResetEmail(email, resetUrl, username);
      if (!emailResult.success) {
        console.error("Password reset email failed to send");
      }
    } else {
      console.warn(
        "No mail transport configured (SMTP_USER/SMTP_PASS or RESEND_API_KEY); password reset email was not sent",
      );
    }

    return NextResponse.json({
      message: "パスワードリセットのメールを送信しました",
    });
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      console.error("Password reset (POST) error occurred");
    } else {
      console.error("Password reset (POST) error:", error);
    }
    return NextResponse.json(
      { error: "パスワードリセット中にエラーが発生しました" },
      { status: 500 },
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit(`reset-password-put:${clientIp}`, {
      windowMs: 15 * 60 * 1000,
      maxRequests: 5,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "リクエストが多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 },
      );
    }

    const { token, newPassword } = await readJsonSafe(request);

    if (typeof token !== "string" || typeof newPassword !== "string" || !token || !newPassword) {
      return NextResponse.json({ error: "必要な情報が不足しています" }, { status: 400 });
    }

    if (!token.startsWith("pwr_")) {
      return NextResponse.json({ error: "無効または期限切れのトークンです" }, { status: 400 });
    }

    const { validatePasswordRequirements } = await import("@/lib/passwordStrength");
    const passwordValidation = validatePasswordRequirements(newPassword);
    if (!passwordValidation.valid) {
      return NextResponse.json({ error: passwordValidation.errors[0] }, { status: 400 });
    }

    const db = await getDb();
    const resetTokenHash = hashOpaqueToken(token);

    const result = db.exec(
      "SELECT id FROM users WHERE reset_token = ? AND datetime(reset_token_expiry) > datetime('now')",
      [resetTokenHash],
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "無効または期限切れのトークンです" }, { status: 400 });
    }

    const userId = result[0].values[0][0] as number;

    const bcrypt = await import("bcryptjs");
    const { addPepper, isPepperConfigured } = await import("@/lib/crypto");
    const passwordToHash = isPepperConfigured() ? addPepper(newPassword) : newPassword;
    const hashedPassword = await bcrypt.hash(passwordToHash, 12);

    db.run(
      "UPDATE users SET password = ?, reset_token = NULL, reset_token_expiry = NULL, login_key_hash = NULL, login_key_issued_at = NULL WHERE id = ? AND reset_token = ? AND datetime(reset_token_expiry) > datetime('now')",
      [hashedPassword, userId, resetTokenHash],
    );
    if (db.getRowsModified() === 0) {
      return NextResponse.json({ error: "無効または期限切れのトークンです" }, { status: 400 });
    }

    await saveDb();

    await deleteAllUserSessions(userId);

    return NextResponse.json({ message: "パスワードを更新しました" });
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      console.error("Password reset (PUT) error occurred");
    } else {
      console.error("Password reset (PUT) error:", error);
    }
    return NextResponse.json(
      { error: "パスワードリセット中にエラーが発生しました" },
      { status: 500 },
    );
  }
}
