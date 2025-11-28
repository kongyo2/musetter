import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

// おすすめユーザーキャッシュ（10分間有効）- おすすめは頻繁に変わらないため長めに
let recommendedCache: { data: any[]; timestamp: number } | null = null;
const CACHE_TTL = 10 * 60 * 1000;

// おすすめユーザーを取得（認証バッジユーザーを優先、自分以外）
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const currentUserId = searchParams.get('userId');
    const limit = Math.min(parseInt(searchParams.get('limit') || '3'), 10);

    const db = await getDb();
    const now = Date.now();

    // ログインしていないユーザーにはキャッシュを返す
    if (!currentUserId && recommendedCache && now - recommendedCache.timestamp < CACHE_TTL) {
      return NextResponse.json(recommendedCache.data.slice(0, limit));
    }

    // 認証バッジユーザーを優先して取得
    let query = `
      SELECT id, username, display_name, avatar_url, bio, is_verified
      FROM users
    `;
    const params: (string | number)[] = [];

    if (currentUserId) {
      // 自分とすでにフォローしているユーザーを除外
      query += `
        WHERE id != ?
        AND id NOT IN (
          SELECT following_id FROM follows WHERE follower_id = ?
        )
      `;
      params.push(parseInt(currentUserId), parseInt(currentUserId));
    }

    // 認証バッジユーザーを優先、その後ランダム
    query += ' ORDER BY is_verified DESC, RANDOM() LIMIT ?';
    params.push(10); // キャッシュ用に多めに取得

    const result = db.exec(query, params);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const users = result[0].values.map((row) => {
      const user: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        user[col] = row[idx];
      });
      return user;
    });

    // ログインしていない場合はキャッシュを更新
    if (!currentUserId) {
      recommendedCache = { data: users, timestamp: now };
    }

    return NextResponse.json(users.slice(0, limit), {
      headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' }
    });
  } catch (error) {
    console.error('Get recommended users error:', error);
    return NextResponse.json({ error: 'Failed to get users' }, { status: 500 });
  }
}
