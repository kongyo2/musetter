import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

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

// データエクスポート
export async function GET(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await getDb();
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") || "users";
    const format = searchParams.get("format") || "json";

    let data: Record<string, unknown>[] = [];
    let filename = "";

    switch (type) {
      case "users": {
        const result = db.exec(`
          SELECT u.id, u.username, u.display_name, u.email, u.bio, u.created_at, u.is_verified, u.is_private,
                 COALESCE(w.balance, 0) as balance
          FROM users u
          LEFT JOIN wallets w ON u.id = w.user_id
          ORDER BY u.created_at DESC
        `);
        if (result.length > 0) {
          data = result[0].values.map((row) => ({
            id: row[0],
            username: row[1],
            display_name: row[2],
            email: row[3],
            bio: row[4],
            created_at: row[5],
            is_verified: row[6],
            is_private: row[7],
            balance: row[8],
          }));
        }
        filename = `users_export_${new Date().toISOString().split("T")[0]}`;
        break;
      }

      case "posts": {
        const result = db.exec(`
          SELECT p.id, p.user_id, u.username, p.content, p.image_url, p.created_at,
            p.likes_count, p.comments_count, p.views_count
          FROM posts p
          LEFT JOIN users u ON p.user_id = u.id
          ORDER BY p.created_at DESC
          LIMIT 10000
        `);
        if (result.length > 0) {
          data = result[0].values.map((row) => ({
            id: row[0],
            user_id: row[1],
            username: row[2],
            content: row[3],
            image_url: row[4],
            created_at: row[5],
            likes_count: row[6],
            comments_count: row[7],
            views_count: row[8],
          }));
        }
        filename = `posts_export_${new Date().toISOString().split("T")[0]}`;
        break;
      }

      case "reports": {
        const result = db.exec(`
          SELECT r.*, 
            reporter.username as reporter_username,
            reported.username as reported_username
          FROM reports r
          LEFT JOIN users reporter ON r.reporter_id = reporter.id
          LEFT JOIN users reported ON r.reported_user_id = reported.id
          ORDER BY r.created_at DESC
        `);
        if (result.length > 0) {
          const columns = result[0].columns;
          data = result[0].values.map((row) => {
            const obj: Record<string, unknown> = {};
            columns.forEach((col, i) => { obj[col] = row[i]; });
            return obj;
          });
        }
        filename = `reports_export_${new Date().toISOString().split("T")[0]}`;
        break;
      }

      case "transactions": {
        const result = db.exec(`
          SELECT t.*, u.username
          FROM transactions t
          LEFT JOIN users u ON t.user_id = u.id
          ORDER BY t.created_at DESC
          LIMIT 10000
        `);
        if (result.length > 0) {
          const columns = result[0].columns;
          data = result[0].values.map((row) => {
            const obj: Record<string, unknown> = {};
            columns.forEach((col, i) => { obj[col] = row[i]; });
            return obj;
          });
        }
        filename = `transactions_export_${new Date().toISOString().split("T")[0]}`;
        break;
      }

      case "contacts": {
        const result = db.exec(`SELECT * FROM contacts ORDER BY created_at DESC`);
        if (result.length > 0) {
          const columns = result[0].columns;
          data = result[0].values.map((row) => {
            const obj: Record<string, unknown> = {};
            columns.forEach((col, i) => { obj[col] = row[i]; });
            return obj;
          });
        }
        filename = `contacts_export_${new Date().toISOString().split("T")[0]}`;
        break;
      }

      default:
        return NextResponse.json({ error: "Invalid export type" }, { status: 400 });
    }

    if (format === "csv") {
      if (data.length === 0) {
        return new NextResponse("No data", { status: 200 });
      }
      const headers = Object.keys(data[0]);
      const csvRows = [
        headers.join(","),
        ...data.map((row) =>
          headers.map((h) => {
            const val = row[h];
            if (val === null || val === undefined) return "";
            const str = String(val).replace(/"/g, '""');
            return str.includes(",") || str.includes('"') || str.includes("\n")
              ? `"${str}"`
              : str;
          }).join(",")
        ),
      ];
      const csv = csvRows.join("\n");

      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}.csv"`,
        },
      });
    }

    return NextResponse.json({
      filename: `${filename}.json`,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("Export error:", error);
    return NextResponse.json({ error: "Failed to export data" }, { status: 500 });
  }
}
