import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken } from '@/lib/middleware/auth';
import crypto from 'crypto';

// 招待コードを取得または生成
export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const db = await getDb();

    // 既存の招待コードを確認
    const stmt = db.prepare('SELECT invite_code, invited_count FROM users WHERE id = ?');
    stmt.bind([auth.userId]);
    
    if (stmt.step()) {
      const row = stmt.get();
      let inviteCode = row[0] as string | null;
      const invitedCount = (row[1] as number) || 0;
      stmt.free();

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
    
    stmt.free();
    return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
  } catch (error) {
    console.error('Invite GET error:', error);
    return NextResponse.json({ error: '招待情報の取得に失敗しました' }, { status: 500 });
  }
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
    const inviterStmt = db.prepare('SELECT id, username FROM users WHERE invite_code = ? AND id != ?');
    inviterStmt.bind([inviteCode.toUpperCase(), newUserId]);
    
    if (!inviterStmt.step()) {
      inviterStmt.free();
      return NextResponse.json({ error: '無効な招待コードです' }, { status: 400 });
    }
    
    const inviterRow = inviterStmt.get();
    const inviterId = inviterRow[0] as number;
    inviterStmt.free();

    // 既に招待済みかチェック
    const checkStmt = db.prepare('SELECT id FROM users WHERE id = ? AND invited_by = ?');
    checkStmt.bind([newUserId, inviterId]);
    const alreadyInvited = checkStmt.step();
    checkStmt.free();

    if (alreadyInvited) {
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
