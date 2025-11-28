import { NextRequest, NextResponse } from "next/server";
import { generateSecret, generateOTPAuthURI, generateBackupCodes } from "@/lib/totp";
import { getDb, saveDb } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { checkRateLimit } from "@/lib/rateLimit";
import { verifyAccessToken } from "@/lib/middleware/auth";

// 2FAセットアップを開始
export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // アクセストークンで認証
    const payload = await verifyAccessToken(request);
    if (!payload) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // レート制限（1時間に5回まで）
    const rateLimit = checkRateLimit(`2fa-setup:${payload.userId}`, { windowMs: 60 * 60 * 1000, maxRequests: 5 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "セットアップ試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const db = await getDb();

    // 既に2FAが有効か確認
    const userResult = db.exec(
      "SELECT totp_secret, totp_enabled FROM users WHERE id = ?",
      [payload.userId]
    );
    
    if (userResult.length > 0 && userResult[0].values.length > 0) {
      const totpEnabled = userResult[0].values[0][1];
      if (totpEnabled === 1) {
        return NextResponse.json(
          { error: "2要素認証は既に有効です" },
          { status: 400 }
        );
      }
    }

    // 新しいシークレットを生成
    const secret = generateSecret();
    const backupCodes = generateBackupCodes();

    // バックアップコードを暗号化して保存
    const { encrypt, isEncryptionConfigured } = await import("@/lib/crypto");
    const backupCodesData = isEncryptionConfigured() 
      ? encrypt(JSON.stringify(backupCodes))
      : JSON.stringify(backupCodes);

    // 一時的にシークレットを保存（まだ有効化しない）
    db.run(
      "UPDATE users SET totp_secret_temp = ?, backup_codes_temp = ? WHERE id = ?",
      [secret, backupCodesData, payload.userId]
    );
    await saveDb();

    // QRコード用のURIを生成
    const otpAuthUri = generateOTPAuthURI(secret, payload.username);

    await logAudit("2FA_SETUP_STARTED", {
      userId: payload.userId,
      details: "2FA setup initiated",
    });

    return NextResponse.json({
      secret,
      otpAuthUri,
      backupCodes,
    });
  } catch (error) {
    console.error("2FA setup error:", error);
    return NextResponse.json(
      { error: "2FAのセットアップに失敗しました" },
      { status: 500 }
    );
  }
}
