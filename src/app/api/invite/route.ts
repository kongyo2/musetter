import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken } from '@/lib/middleware/auth';
import crypto from 'crypto';

// 招待コードを取得または生成
export async function GET(request: NextRequest) {
  const auth = await verifyAccessToken(request);
  if (!auth) {
    return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
  }

  const db = await getDb();

  // 既存の招待コードを確認
  const existing = db.exec(
    'SELECT invite_code, invited_count FROM users WHERE id = ?',
    [auth.userId]
  );

  if (existing.length > 0 && existing[0].values.length > 0) {
    let inviteCode = existing[0].values[0][0] as string | null;
    const invitedCount = (existing[0].values[0][1] as number) || 0;

    // 招待コードがなければ生成
    if (!inviteCode) {
      inviteCode = crypto.randomBytes(4).toString('hex').toUpperCase();
      db.run('UPDATE users SET invite_code = ? WHERE id = ?', [inviteCode, auth.userId]);
      await saveDb();
    }

    return NextResponse.json({
      inviteCode,
      invitedCount,
      bonusPerInvite: 50,
    });
  }

  return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
}

// 招待コードを使用して登録（サインアップ時に呼ばれる）
export async function POST(request: NextRequest) {
  try {
    const { inviteCode, newUserId } = await request.json();

    if (!inviteCode || !newUserId) {
      return NextResponse.json({ error: '招待コードとユーザーIDが必要です' }, { status: 400 });
    }

    const db = await getDb();

    // 招待コードの所有者を検索
    const inviter = db.exec(
      'SELECT id, username FROM users WHERE invite_code = ? AND id != ?',
      [inviteCode.toUpperCase(), newUserId]
    );

    if (inviter.length === 0 || inviter[0].values.length === 0) {
      return NextResponse.json({ error: '無効な招待コードです' }, { status: 400 });
    }

    const inviterId = inviter[0].values[0][0] as number;

    // 既に招待済みかチェック
    const alreadyInvited = db.exec(
      'SELECT id FROM users WHERE id = ? AND invited_by = ?',
      [newUserId, inviterId]
    );

    if (alreadyInvited.length > 0 && alreadyInvited[0].values.length > 0) {
      return NextResponse.json({ error: '既に招待済みです' }, { status: 400 });
    }

    // 新規ユーザーに招待者を記録
    db.run('UPDATE users SET invited_by = ? WHERE id = ?', [inviterId, newUserId]);

    // 招待者の招待数を増加
    db.run('UPDATE users SET invited_count = COALESCE(invited_count, 0) + 1 WHERE id = ?', [inviterId]);

    // 両者にボーナスを付与
    const { addCoins } = await import('@/lib/models/wallet');
    const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');

    // 招待者にボーナス
    await addCoins(inviterId, COIN_REWARDS.INVITE_BONUS, TRANSACTION_TYPES.INVITE_BONUS, '友達招待ボーナス');

    // 新規ユーザーにもボーナス
    await addCoins(newUserId, COIN_REWARDS.INVITE_BONUS, TRANSACTION_TYPES.INVITE_BONUS, '招待コード使用ボーナス');

    await saveDb();

    return NextResponse.json({
      success: true,
      message: '招待ボーナスが付与されました！',
      bonus: COIN_REWARDS.INVITE_BONUS,
    });
  } catch (error) {
    console.error('Invite error:', error);
    return NextResponse.json({ error: '招待処理に失敗しました' }, { status: 500 });
  }
}
