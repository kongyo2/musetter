import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken } from '@/lib/middleware/auth';
import { getOrCreateWallet, spendCoins } from '@/lib/models/wallet';
import { SHOP_CONFIG, SHOP_TRANSACTION_TYPES } from '@/lib/db/schema-economy';

// サブスクリプション状態を取得
export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const db = await getDb();
    
    // アクティブなサブスクリプションを取得
    const result = db.exec(`
      SELECT * FROM subscriptions 
      WHERE user_id = ? AND expires_at > datetime('now')
      ORDER BY expires_at DESC
    `, [auth.userId]);

    const subscriptions: Record<string, any> = {};
    
    if (result.length > 0 && result[0].values.length > 0) {
      const columns = result[0].columns;
      result[0].values.forEach((row: any) => {
        const sub: any = {};
        columns.forEach((col: string, idx: number) => {
          sub[col] = row[idx];
        });
        subscriptions[sub.type] = sub;
      });
    }

    // ウォレット残高も取得
    const wallet = await getOrCreateWallet(auth.userId);

    return NextResponse.json({
      subscriptions,
      balance: wallet.balance,
      items: SHOP_CONFIG,
    });
  } catch (error) {
    console.error('Shop GET error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}

// サブスクリプション購入
export async function POST(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const body = await request.json();
    const { itemId } = body;

    // アイテムの検証
    const item = Object.values(SHOP_CONFIG).find((i: any) => i.id === itemId);
    if (!item) {
      return NextResponse.json({ error: '無効なアイテムです' }, { status: 400 });
    }

    const db = await getDb();

    // 既存のサブスクリプションを確認
    const existingResult = db.exec(`
      SELECT * FROM subscriptions 
      WHERE user_id = ? AND type = ? AND expires_at > datetime('now')
    `, [auth.userId, itemId]);

    if (existingResult.length > 0 && existingResult[0].values.length > 0) {
      return NextResponse.json({ error: '既にこのサブスクリプションは有効です' }, { status: 400 });
    }

    // 残高確認と消費
    const wallet = await getOrCreateWallet(auth.userId);
    if (wallet.balance < item.price) {
      return NextResponse.json({ 
        error: `残高が不足しています（必要: ${item.price}コイン、残高: ${wallet.balance}コイン）` 
      }, { status: 400 });
    }

    // コインを消費
    await spendCoins(
      auth.userId, 
      item.price, 
      SHOP_TRANSACTION_TYPES.SUBSCRIPTION_PURCHASE,
      `${item.name}購入（${item.duration_days}日間）`
    );

    // サブスクリプションを作成
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + item.duration_days);

    db.run(`
      INSERT INTO subscriptions (user_id, type, expires_at)
      VALUES (?, ?, ?)
    `, [auth.userId, itemId, expiresAt.toISOString()]);

    // 青バッジの場合、ユーザーテーブルも更新
    if (itemId === 'blue_badge') {
      db.run('UPDATE users SET is_verified = 1 WHERE id = ?', [auth.userId]);
    }

    await saveDb();

    return NextResponse.json({
      success: true,
      message: `${item.name}を購入しました！`,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (error) {
    console.error('Shop POST error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
