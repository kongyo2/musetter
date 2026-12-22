import crypto from "crypto";

import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";

import { generateAccountNumber, syntheticEmailFor } from "@/lib/accountNumber";
import { sendVerificationEmail, isMailConfigured } from "@/lib/email";
import { generateCSRFToken } from "@/lib/jwt";
import { getClientIp } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { createUser, publicEmail } from "@/lib/models/user";
import { checkRateLimit } from "@/lib/rateLimit";
import { isReservedPath } from "@/lib/reservedRoutes";
import { isValidUsername, isValidEmail, isValidDisplayName } from "@/lib/sanitize";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { issueSessionTokens } from "@/lib/tokenIssue";

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit(`signup:${clientIp}`, {
      windowMs: 60 * 60 * 1000,
      maxRequests: 5,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "登録試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 },
      );
    }

    const body = await readJsonSafe(request);
    const { username, displayName, birthDate, inviteCode } = body;

    if (typeof username !== "string" || typeof displayName !== "string") {
      return NextResponse.json({ error: "必須項目が入力されていません" }, { status: 400 });
    }
    if (birthDate !== undefined && birthDate !== null && typeof birthDate !== "string") {
      return NextResponse.json({ error: "生年月日の形式が正しくありません" }, { status: 400 });
    }
    if (inviteCode !== undefined && inviteCode !== null && typeof inviteCode !== "string") {
      return NextResponse.json({ error: "招待コードの形式が正しくありません" }, { status: 400 });
    }

    let password: string = typeof body.password === "string" ? body.password : "";
    let generatedPassphrase: string | null = null;
    if (!password) {
      const { generatePassphrase } = await import("@/lib/passphrase");
      generatedPassphrase = generatePassphrase();
      password = generatedPassphrase;
    }
    const email: string | undefined =
      typeof body.email === "string" && body.email.trim() ? body.email.trim() : undefined;

    if (!username || !displayName) {
      return NextResponse.json({ error: "必須項目が入力されていません" }, { status: 400 });
    }

    if (!isValidUsername(username)) {
      return NextResponse.json(
        { error: "ユーザー名は1〜20文字の英数字とアンダースコアのみ使用できます" },
        { status: 400 },
      );
    }

    if (isReservedPath(username)) {
      return NextResponse.json({ error: "このユーザー名は使用できません" }, { status: 400 });
    }

    if (email && !isValidEmail(email)) {
      return NextResponse.json(
        { error: "有効なメールアドレスを入力してください" },
        { status: 400 },
      );
    }

    if (!isValidDisplayName(displayName)) {
      return NextResponse.json({ error: "表示名は1〜50文字で入力してください" }, { status: 400 });
    }

    if (!generatedPassphrase) {
      const { validatePasswordRequirements } = await import("@/lib/passwordStrength");
      const passwordValidation = validatePasswordRequirements(password);
      if (!passwordValidation.valid) {
        return NextResponse.json({ error: passwordValidation.errors[0] }, { status: 400 });
      }
    }

    const { addPepper, isPepperConfigured } = await import("@/lib/crypto");
    const passwordToHash = isPepperConfigured() ? addPepper(password) : password;
    const hashedPassword = await bcrypt.hash(passwordToHash, 12);

    const accountNumber = generateAccountNumber();

    const emailToRegister = email || syntheticEmailFor(accountNumber);
    const requiresVerification = Boolean(email);

    const verificationToken = requiresVerification ? crypto.randomBytes(32).toString("hex") : null;

    const user = await createUser(
      username,
      displayName,
      emailToRegister,
      hashedPassword,
      undefined,
      undefined,
      verificationToken || undefined,
      birthDate,
      accountNumber,
    );

    const { generateLoginKey, hashLoginKey } = await import("@/lib/loginKey");
    const loginKey = generateLoginKey();
    {
      const { getDb: getDbForKey, saveDb: saveDbForKey } = await import("@/lib/db");
      const dbForKey = await getDbForKey();
      dbForKey.run(
        "UPDATE users SET login_key_hash = ?, login_key_issued_at = CURRENT_TIMESTAMP WHERE id = ?",
        [hashLoginKey(loginKey), user.id],
      );
      await saveDbForKey();
    }

    const baseUrl = getSiteBaseUrl(request);
    const verificationUrl = verificationToken
      ? `${baseUrl}/api/auth/verify?token=${verificationToken}`
      : null;

    if (verificationUrl && process.env.NODE_ENV !== "production") {
    }

    if (verificationUrl && isMailConfigured()) {
      const emailResult = await sendVerificationEmail(emailToRegister, verificationUrl, username);

      if (!emailResult.success) {
        console.error("Failed to send verification email:", emailResult.error);
        const { accessToken: failToken, refreshToken: failRefresh } = await issueSessionTokens(
          user.id,
          user.username,
          undefined,
          getClientIp(request),
          request.headers.get("user-agent") || "unknown",
        );
        const failCsrf = generateCSRFToken();
        const failResponse = NextResponse.json({
          data: {
            user: {
              id: user.id,
              email: publicEmail(user),
              username: user.username,
              display_name: user.display_name,
              email_verified: 0,
            },
            accessToken: failToken,
            accountNumber,
            initialPassphrase: generatedPassphrase,
            loginKey,
          },
          message: generatedPassphrase
            ? "登録が完了しました。ただし確認メールを送信できませんでした。パスフレーズは自動発行されました。この画面を閉じると再表示できません。"
            : "登録が完了しました。ただし確認メールを送信できませんでした。アカウント番号は必ず控えてください。",
          warning: "email_send_failed",
        });
        failResponse.cookies.set("refreshToken", failRefresh, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 7 * 24 * 60 * 60,
          path: "/",
        });
        failResponse.cookies.set("csrfToken", failCsrf, {
          httpOnly: false,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 7 * 24 * 60 * 60,
          path: "/",
        });
        return failResponse;
      }

      console.log("Verification email sent successfully");
    } else if (verificationUrl) {
      console.warn("Verification email not sent: mail transport is not configured");
    }

    let inviteBonus = false;
    if (inviteCode) {
      try {
        const { applyInviteBonus } = await import("@/lib/models/invite");
        const inviteResult = await applyInviteBonus(inviteCode, user.id);
        if (inviteResult.success) {
          inviteBonus = true;
          console.log("Invite bonus applied for user:", user.id);
        } else {
          console.warn("Invite bonus skipped:", inviteResult.error);
        }
      } catch (e) {
        console.error("Failed to apply invite bonus:", e);
      }
    }

    console.log("Signup success:", { userId: user.id });

    const userPayload = {
      id: user.id,
      email: requiresVerification ? publicEmail(user) : null,
      username: user.username,
      display_name: user.display_name,
      email_verified: 0,
    };

    if (!requiresVerification) {
      const { accessToken, refreshToken } = await issueSessionTokens(
        user.id,
        user.username,
        undefined,
        getClientIp(request),
        request.headers.get("user-agent") || "unknown",
      );
      const csrfToken = generateCSRFToken();
      const keepNote = generatedPassphrase
        ? "パスフレーズを自動発行しました。この画面を閉じると再表示できないので、必ず控えてください。"
        : "アカウント番号は必ず控えてください。";
      const response = NextResponse.json({
        data: {
          user: userPayload,
          accessToken,
          accountNumber,
          initialPassphrase: generatedPassphrase,
          loginKey,
        },
        message: inviteBonus
          ? `登録が完了しました。招待ボーナス50 MSCを獲得！${keepNote}`
          : `登録が完了しました。${keepNote}`,
      });
      response.cookies.set("refreshToken", refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60,
        path: "/",
      });
      response.cookies.set("csrfToken", csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60,
        path: "/",
      });
      response.cookies.set("accessToken", accessToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 15 * 60,
        path: "/",
      });
      return response;
    }

    return NextResponse.json({
      data: { user: userPayload, accountNumber, initialPassphrase: generatedPassphrase, loginKey },
      message: inviteBonus
        ? "登録が完了しました。招待ボーナス50 MSCを獲得！メールアドレスの確認をお願いします。"
        : "登録が完了しました。メールアドレスの確認をお願いします。",
    });
  } catch (error: unknown) {
    if (process.env.NODE_ENV === "production") {
      console.error("Signup error occurred");
      const isDuplicate = error instanceof Error && error.message.includes("既に使用されています");
      const errorMessage = isDuplicate ? error.message : "登録処理中にエラーが発生しました";
      return NextResponse.json({ error: errorMessage }, { status: isDuplicate ? 409 : 500 });
    } else {
      console.error("Signup error:", error);
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Internal server error" },
        { status: 500 },
      );
    }
  }
}
