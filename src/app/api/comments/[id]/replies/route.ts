import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { sanitizeContent, isValidPostContent } from '@/lib/sanitize';

function validateId(id: string): number | null {
  const num = parseInt(id);
  if (isNaN(num) || num <= 0) return null;
  return num;
}

// 返信への返信一覧を取得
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

    const db = await getDb();
    
    const result = db.exec(`
      SELECT 
        cr.id,
        cr.content,
        cr.created_at,
        cr.user_id,
        cr.likes_count,
        u.username,
        u.display_name,
        u.avatar_url
      FROM comment_replies cr
      JOIN users u ON cr.user_id = u.id
      WHERE cr.comment_id = ?
      ORDER BY cr.created_at ASC
    `, [commentId]);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const replies = result[0].values.map((row: any) => {
      const reply: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        reply[col] = row[idx];
      });
      reply.likes_count = reply.likes_count || 0;
      return reply;
    });

    return NextResponse.json(replies);
  } catch (error) {
    console.error('Get comment replies error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// 返信への返信を投稿
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: 'Invalid comment ID' }, { status: 400 });
    }

    const body = await request.json();
    const { userId, content } = body;

    if (!userId || typeof userId !== 'number' || userId <= 0) {
      return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
    }

    if (!content || typeof content !== 'string') {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }

    const sanitizedContent = sanitizeContent(content);
    if (!isValidPostContent(sanitizedContent)) {
      return NextResponse.json({ error: 'Content must be between 1 and 280 characters' }, { status: 400 });
    }

    const db = await getDb();

    // コメントが存在するか確認
    const commentCheck = db.exec('SELECT id FROM comments WHERE id = ?', [commentId]);
    if (commentCheck.length === 0 || commentCheck[0].values.length === 0) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }

    // 返信を作成
    db.run(
      'INSERT INTO comment_replies (comment_id, user_id, content) VALUES (?, ?, ?)',
      [commentId, userId, sanitizedContent]
    );

    await saveDb();

    // 作成した返信を取得
    const result = db.exec(`
      SELECT 
        cr.id,
        cr.content,
        cr.created_at,
        cr.user_id,
        cr.likes_count,
        u.username,
        u.display_name,
        u.avatar_url
      FROM comment_replies cr
      JOIN users u ON cr.user_id = u.id
      WHERE cr.id = (SELECT MAX(id) FROM comment_replies)
    `);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: 'Failed to create reply' }, { status: 500 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const reply: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      reply[col] = row[idx];
    });

    return NextResponse.json(reply, { status: 201 });
  } catch (error) {
    console.error('Create comment reply error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
