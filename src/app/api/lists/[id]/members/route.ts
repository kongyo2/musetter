import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';

// リストメンバー一覧取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const listId = parseInt(id);
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    const db = await getDb();

    // リストの公開設定を確認
    const listResult = db.exec(
      "SELECT user_id, is_private FROM lists WHERE id = ?",
      [listId]
    );

    if (listResult.length === 0 || listResult[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    const listOwnerId = listResult[0].values[0][0] as number;
    const isPrivate = listResult[0].values[0][1] as number;

    // プライベートリストの場合、所有者のみアクセス可能
    if (isPrivate && (!userId || parseInt(userId) !== listOwnerId)) {
      return NextResponse.json({ error: "This list is private" }, { status: 403 });
    }

    const result = db.exec(`
      SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio
      FROM list_members lm
      JOIN users u ON lm.user_id = u.id
      WHERE lm.list_id = ?
      ORDER BY lm.created_at DESC
    `, [listId]);

    if (result.length === 0) return NextResponse.json([]);

    const columns = result[0].columns;
    const members = result[0].values.map(row => {
      const member: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        member[col] = row[idx];
      });
      return member;
    });

    return NextResponse.json(members);
  } catch (error) {
    console.error('Get list members error:', error);
    return NextResponse.json({ error: 'Failed to get members' }, { status: 500 });
  }
}

// メンバー追加
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const listId = parseInt(id);
    const { memberId } = await request.json();

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    if (!memberId) {
      return NextResponse.json({ error: 'memberId is required' }, { status: 400 });
    }

    const db = await getDb();

    // オーナー確認
    const ownerCheck = db.exec('SELECT user_id FROM lists WHERE id = ?', [listId]);
    if (ownerCheck.length === 0 || ownerCheck[0].values[0][0] !== userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    // 既に追加されているか確認
    const existCheck = db.exec(
      'SELECT id FROM list_members WHERE list_id = ? AND user_id = ?',
      [listId, memberId]
    );
    if (existCheck.length > 0 && existCheck[0].values.length > 0) {
      return NextResponse.json({ error: 'Already a member' }, { status: 400 });
    }

    db.run(
      'INSERT INTO list_members (list_id, user_id) VALUES (?, ?)',
      [listId, memberId]
    );
    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Add member error:', error);
    return NextResponse.json({ error: 'Failed to add member' }, { status: 500 });
  }
}

// メンバー削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const listId = parseInt(id);
    const { memberId } = await request.json();

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    if (!memberId) {
      return NextResponse.json({ error: 'memberId is required' }, { status: 400 });
    }

    const db = await getDb();

    // オーナー確認
    const ownerCheck = db.exec('SELECT user_id FROM lists WHERE id = ?', [listId]);
    if (ownerCheck.length === 0 || ownerCheck[0].values[0][0] !== userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    db.run(
      'DELETE FROM list_members WHERE list_id = ? AND user_id = ?',
      [listId, memberId]
    );
    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Remove member error:', error);
    return NextResponse.json({ error: 'Failed to remove member' }, { status: 500 });
  }
}
