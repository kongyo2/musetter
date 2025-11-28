import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/middleware/auth';
import { transferCoins } from '@/lib/models/wallet';
import { getDb } from '@/lib/db';

// 送金
export async function POST(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const body = await request.json();
    const { receiverUsername, amount, message } = body;

    if (!receiverUsername || !amount) {
      return NextResponse.json({ error: '送金先と金額は必須です' }, { status: 400 });
    }

    const parsedAmount = parseInt(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json({ error: '有効な金額を入力してください' }, { status: 400 });
    }

    // 受取人のユーザーIDを取得
    const db = await getDb();
    const receiverResult = db.exec(
      `SELECT id FROM users WHERE username = ?`,
      [receiverUsername]
    );

    if (receiverResult.length === 0 || receiverResult[0].values.length === 0) {
      return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
    }

    const receiverId = receiverResult[0].values[0][0] as number;

    const result = await transferCoins(auth.userId, receiverId, parsedAmount, message);

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ 
      message: `${parsedAmount}ヒカマコインを送金しました`,
      amount: parsedAmount
    });
  } catch (error) {
    console.error('Transfer error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
