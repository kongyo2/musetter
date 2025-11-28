import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken } from "@/lib/middleware/auth";

function validateId(id: string): number | null {
  const num = parseInt(id);
  if (isNaN(num) || num <= 0) return null;
  return num;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: 'Invalid comment ID' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    if (!userId) {
      return NextResponse.json({ bookmarked: false });
    }

    const db = await getDb();
    const result = db.exec(
      'SELECT id FROM comment_bookmarks WHERE comment_id = ? AND user_id = ?',
      [commentId, parseInt(userId)]
    );

    return NextResponse.json({ bookmarked: result.length > 0 && result[0].values.length > 0 });
  } catch (error) {
    console.error('Get comment bookmark error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: 'Invalid comment ID' }, { status: 400 });
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    const db = await getDb();

    const existing = db.exec(
      'SELECT id FROM comment_bookmarks WHERE comment_id = ? AND user_id = ?',
      [commentId, userId]
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ error: 'Already bookmarked' }, { status: 400 });
    }

    db.run(
      'INSERT INTO comment_bookmarks (comment_id, user_id) VALUES (?, ?)',
      [commentId, userId]
    );

    await saveDb();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Bookmark comment error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: 'Invalid comment ID' }, { status: 400 });
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    const db = await getDb();

    db.run(
      'DELETE FROM comment_bookmarks WHERE comment_id = ? AND user_id = ?',
      [commentId, userId]
    );

    await saveDb();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Unbookmark comment error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
