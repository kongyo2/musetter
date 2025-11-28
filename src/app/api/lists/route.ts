import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';

// リスト一覧取得
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const type = searchParams.get('type') || 'own'; // own, discover

    const db = await getDb();

    if (type === 'discover') {
      // 新しいリストを見つける（公開リストのみ）
      const result = db.exec(`
        SELECT 
          l.id, l.name, l.description, l.is_private, l.user_id, l.created_at,
          u.username, u.display_name, u.avatar_url,
          (SELECT COUNT(*) FROM list_members WHERE list_id = l.id) as member_count,
          (SELECT COUNT(*) FROM list_followers WHERE list_id = l.id) as follower_count
        FROM lists l
        JOIN users u ON l.user_id = u.id
        WHERE l.is_private = 0
        ${userId ? 'AND l.user_id != ?' : ''}
        ORDER BY follower_count DESC, l.created_at DESC
        LIMIT 10
      `, userId ? [parseInt(userId)] : []);

      if (result.length === 0) return NextResponse.json([]);

      const lists = result[0].values.map((row) => ({
        id: row[0],
        name: row[1],
        description: row[2],
        is_private: row[3] === 1,
        user_id: row[4],
        created_at: row[5],
        username: row[6],
        display_name: row[7],
        avatar_url: row[8],
        member_count: row[9],
        follower_count: row[10],
      }));

      return NextResponse.json(lists);
    }

    // 自分のリスト
    if (!userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }

    const result = db.exec(`
      SELECT 
        l.id, l.name, l.description, l.is_private, l.user_id, l.created_at,
        u.username, u.display_name, u.avatar_url,
        (SELECT COUNT(*) FROM list_members WHERE list_id = l.id) as member_count
      FROM lists l
      JOIN users u ON l.user_id = u.id
      WHERE l.user_id = ?
      ORDER BY l.created_at DESC
    `, [parseInt(userId)]);

    if (result.length === 0) return NextResponse.json([]);

    const lists = result[0].values.map((row) => ({
      id: row[0],
      name: row[1],
      description: row[2],
      is_private: row[3] === 1,
      user_id: row[4],
      created_at: row[5],
      username: row[6],
      display_name: row[7],
      avatar_url: row[8],
      member_count: row[9],
    }));

    return NextResponse.json(lists);
  } catch (error) {
    console.error('Get lists error:', error);
    return NextResponse.json({ error: 'Failed to get lists' }, { status: 500 });
  }
}

// リスト作成
export async function POST(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const { verifyAccessToken } = await import("@/lib/middleware/auth");
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { name, description, isPrivate } = await request.json();

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    if (!name) {
      return NextResponse.json({ error: 'name is required' }, { status: 400 });
    }

    const db = await getDb();

    db.run(
      'INSERT INTO lists (user_id, name, description, is_private) VALUES (?, ?, ?, ?)',
      [userId, name.slice(0, 25), description?.slice(0, 100) || null, isPrivate ? 1 : 0]
    );

    const result = db.exec('SELECT MAX(id) FROM lists');
    const listId = result[0]?.values[0]?.[0];

    await saveDb();

    return NextResponse.json({ success: true, listId });
  } catch (error) {
    console.error('Create list error:', error);
    return NextResponse.json({ error: 'Failed to create list' }, { status: 500 });
  }
}
