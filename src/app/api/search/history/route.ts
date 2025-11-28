import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken, requireCSRF } from '@/lib/middleware/auth';

// 検索履歴取得
export async function GET(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    const db = await getDb();
    const result = db.exec(`
      SELECT DISTINCT query, MAX(created_at) as created_at
      FROM search_history
      WHERE user_id = ?
      GROUP BY query
      ORDER BY created_at DESC
      LIMIT 10
    `, [userId]);

    if (result.length === 0) return NextResponse.json([]);

    const history = result[0].values.map(row => ({
      query: row[0],
      created_at: row[1],
    }));

    return NextResponse.json(history);
  } catch (error) {
    console.error('Get search history error:', error);
    return NextResponse.json({ error: 'Failed to get history' }, { status: 500 });
  }
}

// 検索履歴追加
export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { query } = await request.json();

    if (!query?.trim()) {
      return NextResponse.json({ error: 'query is required' }, { status: 400 });
    }

    const db = await getDb();
    db.run(
      'INSERT INTO search_history (user_id, query) VALUES (?, ?)',
      [authUser.userId, query.trim()]
    );
    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Add search history error:', error);
    return NextResponse.json({ error: 'Failed to add history' }, { status: 500 });
  }
}

// 検索履歴削除
export async function DELETE(request: NextRequest) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { query } = await request.json();

    const db = await getDb();

    if (query) {
      // 特定のクエリを削除
      db.run(
        'DELETE FROM search_history WHERE user_id = ? AND query = ?',
        [authUser.userId, query]
      );
    } else {
      // 全履歴を削除
      db.run('DELETE FROM search_history WHERE user_id = ?', [authUser.userId]);
    }

    await saveDb();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete search history error:', error);
    return NextResponse.json({ error: 'Failed to delete history' }, { status: 500 });
  }
}
