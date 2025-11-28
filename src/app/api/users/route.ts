import { NextRequest, NextResponse } from 'next/server';
import { getAllUsers } from '@/lib/models/user';
import { getDb } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    
    // ユーザー名で検索（高速、大文字小文字を区別しない）
    if (username) {
      const db = await getDb();
      const result = db.exec(
        `SELECT id, username, display_name, avatar_url, header_url, bio, location, website, birth_date, is_verified, created_at 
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
    }
    
    // 全ユーザー取得（重い - 必要な場合のみ）
    const users = await getAllUsers();
    return NextResponse.json(users);
  } catch (error) {
    console.error('Error fetching users:', error);
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 });
  }
}
