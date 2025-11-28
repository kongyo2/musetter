import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/middleware/auth';
import { placeBet, getUserBets, settleBets } from '@/lib/models/wallet';
import { BET_CONFIG } from '@/lib/db/schema-economy';

// ベットを作成
export async function POST(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const body = await request.json();
    const { postId, amount, targetLikes, multiplier } = body;

    if (!postId || !amount || !targetLikes || !multiplier) {
      return NextResponse.json({ error: '必須パラメータが不足しています' }, { status: 400 });
    }

    const parsedAmount = parseInt(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json({ error: '有効な金額を入力してください' }, { status: 400 });
    }

    // ティアの検証
    const tier = BET_CONFIG.TIERS.find(t => t.likes === targetLikes && t.multiplier === multiplier);
    if (!tier) {
      return NextResponse.json({ error: '無効なベットティアです' }, { status: 400 });
    }

    const result = await placeBet(auth.userId, postId, parsedAmount, targetLikes, multiplier);

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ 
      message: `${parsedAmount}HMCをベットしました！目標: ${targetLikes}いいね`,
      bet: result.bet
    });
  } catch (error) {
    console.error('Bet error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}

// ベット履歴を取得
export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || undefined;
    const action = searchParams.get('action');

    // ベット精算（管理用）
    if (action === 'settle') {
      const result = await settleBets();
      return NextResponse.json({ 
        message: `${result.settled}件のベットを精算しました`,
        ...result
      });
    }

    // ベット設定を取得
    if (action === 'config') {
      return NextResponse.json({ config: BET_CONFIG });
    }

    const bets = await getUserBets(auth.userId, status);
    return NextResponse.json({ bets });
  } catch (error) {
    console.error('Get bets error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
