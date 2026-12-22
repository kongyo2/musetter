import crypto from "crypto";

import { NextRequest, NextResponse } from "next/server";

import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { checkRateLimit } from "@/lib/rateLimit";

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const db = await getDb();

    const stmt = db.prepare("SELECT invite_code, invited_count FROM users WHERE id = ?");
    stmt.bind([auth.userId]);

    if (stmt.step()) {
      const row = stmt.get();
      let inviteCode = row[0] as string | null;
      const invitedCount = (row[1] as number) || 0;
      stmt.free();

      if (!inviteCode) {
        inviteCode = crypto.randomBytes(4).toString("hex").toUpperCase();
        db.run("UPDATE users SET invite_code = ? WHERE id = ?", [inviteCode, auth.userId]);
        await saveDb();
      }

      return NextResponse.json({
        inviteCode,
        invitedCount,
        bonusPerInvite: 50,
      });
    }

    stmt.free();
    return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
  } catch (error) {
    console.error("Invite GET error:", error);
    return NextResponse.json({ error: "招待情報の取得に失敗しました" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const rateLimit = checkRateLimit(`invite-use:${auth.userId}`, {
      windowMs: 60 * 60 * 1000,
      maxRequests: 5,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "試行回数が多すぎます。しばらく待ってから再試行してください" },
        { status: 429 },
      );
    }

    const body = await readJsonSafe(request);
    const { inviteCode } = body;

    const { applyInviteBonus } = await import("@/lib/models/invite");
    const result = await applyInviteBonus(inviteCode, auth.userId);

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: "招待ボーナスが付与されました！",
      bonus: result.bonus,
    });
  } catch (error) {
    console.error("Invite error:", error);
    return NextResponse.json({ error: "招待処理に失敗しました" }, { status: 500 });
  }
}
