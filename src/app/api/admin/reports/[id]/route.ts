import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { verifyAccessToken } from "@/lib/middleware/auth";

// 管理者チェック（is_adminフラグで検証）
async function isAdmin(userId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    "SELECT id FROM users WHERE id = ? AND is_admin = 1",
    [userId]
  );
  return result.length > 0 && result[0].values.length > 0;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const user = await verifyAccessToken(request);
    if (!user) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // 認証済みユーザーが管理者かチェック
    if (!(await isAdmin(user.userId))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { id } = await params;
    const reportId = parseInt(id);

    if (isNaN(reportId)) {
      return NextResponse.json({ error: "Invalid report ID" }, { status: 400 });
    }

    const body = await request.json();
    const { action } = body;

    if (!action || !["resolve", "dismiss"].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const db = await getDb();

    // 報告が存在するか確認
    const existing = db.exec("SELECT id FROM reports WHERE id = ?", [reportId]);
    if (existing.length === 0 || existing[0].values.length === 0) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    const newStatus = action === "resolve" ? "resolved" : "dismissed";

    db.run("UPDATE reports SET status = ? WHERE id = ?", [newStatus, reportId]);
    await saveDb();

    await logAudit("ADMIN_ACTION", {
      details: `Report ${reportId} ${newStatus}`,
    });

    return NextResponse.json({ success: true, status: newStatus });
  } catch (error) {
    console.error("Admin report action error:", error);
    return NextResponse.json(
      { error: "Failed to update report" },
      { status: 500 }
    );
  }
}
