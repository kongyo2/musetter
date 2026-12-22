import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";

import { logAudit } from "@/lib/audit";
import { addPepper, isPepperConfigured } from "@/lib/crypto";
import { issueLoginResponse } from "@/lib/loginSession";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import {
  getUserByEmailForAuth,
  getUserByUsernameForAuth,
  getUserByAccountNumberForAuth,
} from "@/lib/models/user";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";

const DUMMY_PASSWORD_HASH = "$2b$12$PLD/cQXtgNI/9dkcJ5IbAO04f.ZZMht3bjGAZ2GoRIOZCNbG9nWPe";

import { getClientIp, isUserSuspended } from "@/lib/middleware/auth";

export async function POST(request: NextRequest) {
  const ipAddress = getClientIp(request);
  const userAgent = request.headers.get("user-agent") || "unknown";

  try {
    const rateLimit = checkRateLimit(`signin:${ipAddress}`, rateLimitPresets.auth);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "ログイン試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 },
      );
    }

    const body = await readJsonSafe(request);
    const identifier: string =
      typeof body.identifier === "string" && body.identifier.trim()
        ? body.identifier.trim()
        : typeof body.email === "string"
          ? body.email.trim()
          : "";
    const password = body.password;

    if (!identifier || !password || typeof password !== "string") {
      return NextResponse.json(
        {
          error: "アカウント番号（またはメールアドレス・ユーザー名）とパスワードを入力してください",
        },
        { status: 400 },
      );
    }

    let user = await getUserByAccountNumberForAuth(identifier);
    if (!user) {
      user = await getUserByEmailForAuth(identifier);
    }
    if (!user) {
      user = await getUserByUsernameForAuth(identifier);
    }

    if (!user) {
      if (isPepperConfigured()) {
        await bcrypt.compare(addPepper(password), DUMMY_PASSWORD_HASH);
      }
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);

      await logAudit("USER_LOGIN_FAILED", {
        ipAddress,
        userAgent,
        details: `Login failed: user not found for ${identifier.substring(0, 3)}***`,
      });

      return NextResponse.json(
        { error: "アカウント情報またはパスワードが正しくありません" },
        { status: 400 },
      );
    }

    let isPasswordValid = false;

    if (isPepperConfigured()) {
      isPasswordValid = await bcrypt.compare(addPepper(password), user.password);
    }

    if (!isPasswordValid) {
      isPasswordValid = await bcrypt.compare(password, user.password);
    }

    if (!isPasswordValid) {
      const accountLimit = checkRateLimit(`signin-uid:${user.id}`, {
        windowMs: 15 * 60 * 1000,
        maxRequests: 10,
      });
      await logAudit("USER_LOGIN_FAILED", {
        userId: user.id,
        ipAddress,
        userAgent,
        details: "Login failed: invalid password",
      });

      if (!accountLimit.allowed) {
        return NextResponse.json(
          {
            error:
              "このアカウントへのログイン試行が多すぎます。15分ほど待ってから再試行してください。",
          },
          { status: 429 },
        );
      }

      return NextResponse.json(
        { error: "アカウント情報またはパスワードが正しくありません" },
        { status: 400 },
      );
    }

    if (await isUserSuspended(user.id)) {
      await logAudit("USER_LOGIN_FAILED", {
        userId: user.id,
        ipAddress,
        userAgent,
        details: "Login blocked: account suspended",
      });
      return NextResponse.json(
        { error: "このアカウントは停止されています。管理者にお問い合わせください。" },
        { status: 403 },
      );
    }
    if (Number((user as { totp_enabled?: number | string | null }).totp_enabled) === 1) {
      const code = typeof body.totpCode === "string" ? body.totpCode.trim() : "";
      const { verifySecondFactor } = await import("@/lib/twoFactor");
      if (!code) {
        return NextResponse.json(
          { error: "2段階認証コードを入力してください", requires2FA: true },
          { status: 401 },
        );
      }
      if (!(await verifySecondFactor(user.id, code))) {
        await logAudit("USER_LOGIN_FAILED", {
          userId: user.id,
          ipAddress,
          userAgent,
          details: "Login failed: invalid 2FA code",
        });
        return NextResponse.json(
          { error: "2段階認証コードが正しくありません", requires2FA: true },
          { status: 401 },
        );
      }
    }

    return await issueLoginResponse(user, { ipAddress, userAgent });
  } catch (error: unknown) {
    if (process.env.NODE_ENV === "production") {
      console.error("Signin error occurred");
    } else {
      console.error("Signin error:", error);
    }
    return NextResponse.json({ error: "認証処理中にエラーが発生しました" }, { status: 500 });
  }
}
