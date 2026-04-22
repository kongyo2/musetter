import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

// 管理者認証チェック
function verifyAdmin(request: NextRequest): boolean {
  const token = request.headers.get("X-Admin-Token");
  if (!token) return false;
  
  try {
    const decoded = atob(token);
    const [id, password] = decoded.split(":");
    return id === process.env.ADMIN_DASHBOARD_ID && password === process.env.ADMIN_DASHBOARD_PASSWORD;
  } catch {
    return false;
  }
}

// お問い合わせ一覧取得
export async function GET(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await getDb();
    const result = db.exec(`
      SELECT id, email, category, subject, message, status, created_at
      FROM contacts
      ORDER BY created_at DESC
      LIMIT 100
    `);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const contacts = result[0].values.map((row) => ({
      id: row[0],
      email: row[1],
      category: row[2],
      subject: row[3],
      message: row[4],
      status: row[5] || "pending",
      created_at: row[6],
    }));

    return NextResponse.json(contacts);
  } catch (error) {
    console.error("Get contacts error:", error);
    return NextResponse.json({ error: "Failed to get contacts" }, { status: 500 });
  }
}

// お問い合わせステータス更新
export async function PATCH(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id, status } = await request.json();
    
    if (!id || !status) {
      return NextResponse.json({ error: "ID and status required" }, { status: 400 });
    }

    const validStatuses = ["pending", "resolved", "dismissed"];
    if (!validStatuses.includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const db = await getDb();
    db.run("UPDATE contacts SET status = ? WHERE id = ?", [status, id]);
    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update contact error:", error);
    return NextResponse.json({ error: "Failed to update contact" }, { status: 500 });
  }
}

// お問い合わせ削除
export async function DELETE(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID required" }, { status: 400 });
    }

    const db = await getDb();
    db.run("DELETE FROM contacts WHERE id = ?", [parseInt(id)]);
    await saveDb();

    return NextResponse.json({ success: true, message: "お問い合わせを削除しました" });
  } catch (error) {
    console.error("Delete contact error:", error);
    return NextResponse.json({ error: "Failed to delete contact" }, { status: 500 });
  }
}
