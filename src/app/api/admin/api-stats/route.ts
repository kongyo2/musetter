import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

function verifyAdminToken(token: string): boolean {
  const validId = process.env.ADMIN_DASHBOARD_ID;
  const validPassword = process.env.ADMIN_DASHBOARD_PASSWORD;
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf-8');
    const [id, password] = decoded.split(':');
    return id === validId && password === validPassword;
  } catch { return false; }
}

// APIアクセスログテーブルを作成（存在しない場合）
async function ensureApiLogsTable(db: any) {
  db.run(`
    CREATE TABLE IF NOT EXISTS api_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      endpoint TEXT NOT NULL,
      method TEXT NOT NULL,
      status_code INTEGER,
      response_time INTEGER,
      user_id INTEGER,
      ip_address TEXT,
      user_agent TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  db.run("CREATE INDEX IF NOT EXISTS idx_api_logs_endpoint ON api_logs(endpoint)");
  db.run("CREATE INDEX IF NOT EXISTS idx_api_logs_created ON api_logs(created_at)");
}

export async function GET(request: NextRequest) {
  try {
    const token = request.headers.get('X-Admin-Token');
    if (!token || !verifyAdminToken(token)) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const db = await getDb();
    await ensureApiLogsTable(db);

    const { searchParams } = new URL(request.url);
    const period = searchParams.get('period') || '24'; // hours

    // エンドポイント別アクセス数
    const endpointStats = db.exec(`
      SELECT endpoint, method, COUNT(*) as count, AVG(response_time) as avg_time
      FROM api_logs
      WHERE created_at > datetime('now', '-${period} hours')
      GROUP BY endpoint, method
      ORDER BY count DESC
      LIMIT 20
    `);

    // 時間別アクセス推移
    const hourlyTrend = db.exec(`
      SELECT strftime('%Y-%m-%d %H:00', created_at) as hour, COUNT(*) as count
      FROM api_logs
      WHERE created_at > datetime('now', '-${period} hours')
      GROUP BY hour
      ORDER BY hour ASC
    `);

    // ステータスコード分布
    const statusDistribution = db.exec(`
      SELECT status_code, COUNT(*) as count
      FROM api_logs
      WHERE created_at > datetime('now', '-${period} hours')
      GROUP BY status_code
      ORDER BY count DESC
    `);

    // エラー率
    const totalRequests = Number(db.exec(`
      SELECT COUNT(*) FROM api_logs WHERE created_at > datetime('now', '-${period} hours')
    `)[0]?.values[0]?.[0] || 0);
    
    const errorRequests = Number(db.exec(`
      SELECT COUNT(*) FROM api_logs WHERE created_at > datetime('now', '-${period} hours') AND status_code >= 400
    `)[0]?.values[0]?.[0] || 0);

    // 平均レスポンスタイム
    const avgResponseTime = Number(db.exec(`
      SELECT AVG(response_time) FROM api_logs WHERE created_at > datetime('now', '-${period} hours')
    `)[0]?.values[0]?.[0] || 0);

    // 遅いエンドポイント
    const slowEndpoints = db.exec(`
      SELECT endpoint, method, AVG(response_time) as avg_time, COUNT(*) as count
      FROM api_logs
      WHERE created_at > datetime('now', '-${period} hours')
      GROUP BY endpoint, method
      HAVING avg_time > 500
      ORDER BY avg_time DESC
      LIMIT 10
    `);

    const formatResult = (result: any, columns: string[]) => {
      if (!result[0]) return [];
      return result[0].values.map((row: any) => {
        const obj: any = {};
        columns.forEach((col, i) => obj[col] = row[i]);
        return obj;
      });
    };

    return NextResponse.json({
      endpointStats: formatResult(endpointStats, ['endpoint', 'method', 'count', 'avg_time']),
      hourlyTrend: formatResult(hourlyTrend, ['hour', 'count']),
      statusDistribution: formatResult(statusDistribution, ['status_code', 'count']),
      summary: {
        totalRequests,
        errorRequests,
        errorRate: totalRequests > 0 ? ((errorRequests / totalRequests) * 100).toFixed(2) : 0,
        avgResponseTime: Math.round(avgResponseTime),
      },
      slowEndpoints: formatResult(slowEndpoints, ['endpoint', 'method', 'avg_time', 'count']),
    });
  } catch (error) {
    console.error("API stats error:", error);
    return NextResponse.json({ error: "Failed to fetch API stats" }, { status: 500 });
  }
}

// APIログを記録するためのPOSTエンドポイント
export async function POST(request: NextRequest) {
  try {
    const token = request.headers.get('X-Admin-Token');
    if (!token || !verifyAdminToken(token)) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const db = await getDb();
    await ensureApiLogsTable(db);

    const { endpoint, method, status_code, response_time, user_id, ip_address, user_agent } = await request.json();

    db.run(`
      INSERT INTO api_logs (endpoint, method, status_code, response_time, user_id, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [endpoint, method, status_code, response_time, user_id, ip_address, user_agent]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("API log error:", error);
    return NextResponse.json({ error: "Failed to log API request" }, { status: 500 });
  }
}
