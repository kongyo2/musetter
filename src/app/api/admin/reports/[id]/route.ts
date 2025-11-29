import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { logAudit } from "@/lib/audit";

// 管理者トークン検証
function verifyAdminToken(token: string): boolean {
  const validId = process.env.ADMIN_DASHBOARD_ID;
  const validPassword = process.env.ADMIN_DASHBOARD_PASSWORD;

  try {
    const decoded = Buffer.from(token, "base64").toString("utf-8");
    const [id, password] = decoded.split(":");
    return id === validId && password === validPassword;
  } catch {
    return false;
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 管理者トークンで認証
    const token = request.headers.get("X-Admin-Token");
    if (!token || !verifyAdminToken(token)) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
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
