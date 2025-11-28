import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";

// 会話のメッセージ取得
export async function GET(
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
    const conversationId = parseInt(id);
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    // 認証済みユーザーと一致するか確認
    if (!userId || parseInt(userId) !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const db = await getDb();

    // image_url カラムを追加（既存DBの場合）
    try {
      db.run("ALTER TABLE messages ADD COLUMN image_url TEXT");
    } catch {
      // カラムが既に存在する場合は無視
    }

    // メッセージを取得
    const result = db.exec(`
      SELECT 
        m.id, m.content, m.sender_id, m.is_read, m.created_at, m.image_url,
        u.username, u.display_name, u.avatar_url
      FROM messages m
      JOIN users u ON m.sender_id = u.id
      WHERE m.conversation_id = ?
      ORDER BY m.created_at ASC
    `, [conversationId]);

    const messages = result.length > 0
      ? result[0].values.map(row => ({
          id: row[0],
          content: row[1],
          sender_id: row[2],
          is_read: row[3] === 1,
          created_at: row[4],
          image_url: row[5],
          username: row[6],
          display_name: row[7],
          avatar_url: row[8],
        }))
      : [];

    // 既読にする
    if (userId) {
      db.run(
        'UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ?',
        [conversationId, parseInt(userId)]
      );
      await saveDb();
    }

    return NextResponse.json(messages);
  } catch (error) {
    console.error('Get messages error:', error);
    return NextResponse.json({ error: 'Failed to get messages' }, { status: 500 });
  }
}

// メッセージ送信
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const conversationId = parseInt(id);
    const { userId, content, imageUrl } = await request.json();

    // 認証済みユーザーと一致するか確認
    if (!userId || userId !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    if (!content && !imageUrl) {
      return NextResponse.json({ error: 'content or imageUrl are required' }, { status: 400 });
    }

    const db = await getDb();

    // image_url カラムを追加（既存DBの場合）
    try {
      db.run("ALTER TABLE messages ADD COLUMN image_url TEXT");
    } catch {
      // カラムが既に存在する場合は無視
    }

    // メッセージを追加
    db.run(
      'INSERT INTO messages (conversation_id, sender_id, content, image_url) VALUES (?, ?, ?, ?)',
      [conversationId, userId, content ? content.slice(0, 1000) : '', imageUrl || null]
    );

    // 会話の更新日時を更新
    db.run('UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [conversationId]);

    const msgResult = db.exec('SELECT MAX(id) FROM messages');
    const messageId = msgResult[0]?.values[0]?.[0];

    await saveDb();

    return NextResponse.json({ success: true, messageId });
  } catch (error) {
    console.error('Send message error:', error);
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
  }
}

// メッセージ削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const conversationId = parseInt(id);
    const { userId, messageId } = await request.json();

    // 認証済みユーザーと一致するか確認
    if (!userId || userId !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    if (!messageId) {
      return NextResponse.json({ error: 'messageId is required' }, { status: 400 });
    }

    const db = await getDb();

    // メッセージの所有者確認
    const msg = db.exec(
      'SELECT sender_id FROM messages WHERE id = ? AND conversation_id = ?',
      [messageId, conversationId]
    );

    if (msg.length === 0 || msg[0].values.length === 0) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    if (msg[0].values[0][0] !== userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    db.run('DELETE FROM messages WHERE id = ?', [messageId]);
    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete message error:', error);
    return NextResponse.json({ error: 'Failed to delete message' }, { status: 500 });
  }
}
