import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/middleware/auth';
import { sendTip } from '@/lib/models/wallet';
import { getDb } from '@/lib/db';
import { createNotification } from '@/lib/models/notification';

// チップ（投げ銭）
export async function POST(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const body = await request.json();
    const { postId, amount, message } = body;

    if (!postId || !amount) {
      return NextResponse.json({ error: '投稿IDと金額は必須です' }, { status: 400 });
    }

    const parsedAmount = parseInt(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json({ error: '有効な金額を入力してください' }, { status: 400 });
    }

    // 投稿の所有者を取得
    const db = await getDb();
    const postResult = db.exec(
      `SELECT user_id FROM posts WHERE id = ?`,
      [postId]
    );

    if (postResult.length === 0 || postResult[0].values.length === 0) {
      return NextResponse.json({ error: '投稿が見つかりません' }, { status: 404 });
    }

    const receiverId = postResult[0].values[0][0] as number;

    const result = await sendTip(auth.userId, receiverId, postId, parsedAmount, message);

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    // 通知を作成
    await createNotification(receiverId, auth.userId, 'tip', postId);

    return NextResponse.json({ 
      message: `${parsedAmount}ヒカマコインをチップしました`,
      amount: parsedAmount
    });
  } catch (error) {
    console.error('Tip error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
