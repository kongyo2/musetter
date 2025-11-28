import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken } from "@/lib/middleware/auth";

// 会話一覧取得
export async function GET(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    // 認証済みユーザーと一致するか確認
    if (!userId || parseInt(userId) !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const db = await getDb();
    const userIdNum = parseInt(userId);

    // ユーザーが参加している会話を取得
    const result = db.exec(`
      SELECT 
        c.id as conversation_id,
        c.updated_at,
        (
          SELECT m.content FROM messages m 
          WHERE m.conversation_id = c.id 
          ORDER BY m.created_at DESC LIMIT 1
        ) as last_message,
        (
          SELECT m.created_at FROM messages m 
          WHERE m.conversation_id = c.id 
          ORDER BY m.created_at DESC LIMIT 1
        ) as last_message_at,
        (
          SELECT COUNT(*) FROM messages m 
          WHERE m.conversation_id = c.id AND m.is_read = 0 AND m.sender_id != ?
        ) as unread_count
      FROM conversations c
      JOIN conversation_participants cp ON c.id = cp.conversation_id
      WHERE cp.user_id = ?
      ORDER BY c.updated_at DESC
    `, [userIdNum, userIdNum]);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const conversations = [];
    for (const row of result[0].values) {
      const conversationId = row[0] as number;
      
      // 相手のユーザー情報を取得
      const participantResult = db.exec(`
        SELECT u.id, u.username, u.display_name, u.avatar_url
        FROM conversation_participants cp
        JOIN users u ON cp.user_id = u.id
        WHERE cp.conversation_id = ? AND cp.user_id != ?
      `, [conversationId, userIdNum]);

      const participants = participantResult.length > 0
        ? participantResult[0].values.map(p => ({
            id: p[0],
            username: p[1],
            display_name: p[2],
            avatar_url: p[3],
          }))
        : [];

      conversations.push({
        id: conversationId,
        updated_at: row[1],
        last_message: row[2],
        last_message_at: row[3],
        unread_count: row[4],
        participants,
      });
    }

    return NextResponse.json(conversations);
  } catch (error) {
    console.error('Get conversations error:', error);
    return NextResponse.json({ error: 'Failed to get conversations' }, { status: 500 });
  }
}

// 新しい会話を作成
export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const { checkRateLimit } = await import("@/lib/rateLimit");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // レート制限チェック（1分に10回まで）
    const rateLimit = checkRateLimit(`message:${authUser.userId}`, { windowMs: 60 * 1000, maxRequests: 10 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'メッセージの送信が多すぎます。しばらく待ってから再試行してください。' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const userId = body.userId;

    // 認証済みユーザーと一致するか確認
    if (!userId || userId !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const participantId = body.participantId || body.targetUserId;
    const isGroup = body.isGroup || false;
    const groupName = body.groupName;
    const memberIds = body.memberIds || [];

    const db = await getDb();

    // グループDMの場合
    if (isGroup && memberIds.length >= 2) {
      // 新しいグループ会話を作成
      db.run(
        'INSERT INTO conversations (is_group, group_name) VALUES (?, ?)',
        [1, groupName || null]
      );
      const convResult = db.exec('SELECT MAX(id) FROM conversations');
      const conversationId = convResult[0]?.values[0]?.[0] as number;

      // 作成者を追加
      db.run(
        'INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)',
        [conversationId, userId]
      );

      // メンバーを追加
      for (const memberId of memberIds) {
        db.run(
          'INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)',
          [conversationId, memberId]
        );
      }

      await saveDb();
      return NextResponse.json({ id: conversationId, conversationId });
    }

    // 1対1のDMの場合
    if (!userId || !participantId) {
      return NextResponse.json({ error: 'userId and participantId/targetUserId are required' }, { status: 400 });
    }

    // 既存の1対1会話があるか確認（グループではない）
    const existingResult = db.exec(`
      SELECT cp1.conversation_id
      FROM conversation_participants cp1
      JOIN conversation_participants cp2 ON cp1.conversation_id = cp2.conversation_id
      JOIN conversations c ON cp1.conversation_id = c.id
      WHERE cp1.user_id = ? AND cp2.user_id = ?
      AND (c.is_group = 0 OR c.is_group IS NULL)
      AND (SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = cp1.conversation_id) = 2
    `, [userId, participantId]);

    if (existingResult.length > 0 && existingResult[0].values.length > 0) {
      return NextResponse.json({ conversationId: existingResult[0].values[0][0] });
    }

    // 新しい会話を作成
    db.run('INSERT INTO conversations (is_group) VALUES (0)');
    const convResult = db.exec('SELECT MAX(id) FROM conversations');
    const conversationId = convResult[0]?.values[0]?.[0] as number;

    // 参加者を追加
    db.run('INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [conversationId, userId]);
    db.run('INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)', [conversationId, participantId]);

    await saveDb();

    return NextResponse.json({ id: conversationId, conversationId });
  } catch (error) {
    console.error('Create conversation error:', error);
    return NextResponse.json({ error: 'Failed to create conversation' }, { status: 500 });
  }
}
