import { NextRequest, NextResponse } from "next/server";
import { migrateUserEmails } from "@/lib/models/user";
import { isEncryptionConfigured } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";

// 既存ユーザーのメールを暗号化するマイグレーションAPI
// 本番環境では適切な認証を追加してください
export async function POST(request: NextRequest) {
  try {
    // 管理者キーの検証（簡易的な保護）
    const authHeader = request.headers.get("authorization");
    const adminKey = process.env.ADMIN_API_KEY;

    if (!adminKey || authHeader !== `Bearer ${adminKey}`) {
      await logAudit("ADMIN_ACTION", {
        ipAddress:
          request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown",
        details: "Unauthorized migration attempt",
      });

      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // 暗号化が設定されているか確認
    if (!isEncryptionConfigured()) {
      return NextResponse.json(
        {
          error: "Encryption not configured",
          message:
            "Please set ENCRYPTION_KEY environment variable (min 32 characters)",
        },
        { status: 400 }
      );
    }

    // マイグレーション実行
    const migratedCount = await migrateUserEmails();

    return NextResponse.json({
      success: true,
      migratedCount,
      message: `Successfully migrated ${migratedCount} user emails to encrypted format`,
    });
  } catch (error) {
    console.error("Migration error:", error);
    return NextResponse.json(
      { error: "Migration failed" },
      { status: 500 }
    );
  }
}
