import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    
    // usernameパラメータは必須
    if (!username) {
      return NextResponse.json({ error: 'Username parameter is required' }, { status: 400 });
    }
    
    // ユーザー名で検索（大文字小文字を区別しない）
    const db = await getDb();
    const result = db.exec(
      `SELECT id, username, display_name, avatar_url, header_url, bio, location, website, is_verified, created_at 
       FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1`,
      [username]
    );
    
    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    
    const columns = result[0].columns;
    const row = result[0].values[0];
    const user: Record<string, unknown> = {};
    columns.forEach((col, idx) => { user[col] = row[idx]; });
    
    return NextResponse.json(user);
  } catch (error) {
    console.error('Error fetching users:', error);
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 });
  }
}
