import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { addCoins } from '@/lib/models/wallet/core';
import { TRANSACTION_TYPES } from '@/lib/db/schema-economy';

// 管理者トークン検証（簡易版）
function verifyAdminToken(token: string): boolean {
  // 環境変数から検証（本番ではセッション管理を使用）
  const validId = process.env.ADMIN_DASHBOARD_ID;
  const validPassword = process.env.ADMIN_DASHBOARD_PASSWORD;
  
  // トークンは adminId:adminPassword のBase64エンコード
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf-8');
    const [id, password] = decoded.split(':');
    return id === validId && password === validPassword;
  } catch {
    return false;
  }
}

// ユーザー一覧取得（コイン付与用）
export async function GET(request: NextRequest) {
  try {
    const token = request.headers.get('X-Admin-Token');
    if (!token || !verifyAdminToken(token)) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }
    
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    
    const db = await getDb();
    
    let query = `
      SELECT u.id, u.username, u.display_name, u.avatar_url, 
             COALESCE(w.balance, 0) as balance
      FROM users u
      LEFT JOIN wallets w ON u.id = w.user_id
    `;
    
    const params: (string | number)[] = [];
    
    if (search) {
      query += ` WHERE u.username LIKE ? OR u.display_name LIKE ?`;
      params.push(`%${search}%`, `%${search}%`);
    }
    
    query += ` ORDER BY u.id DESC LIMIT 50`;
    
    const result = db.exec(query, params);
    
    if (result.length === 0) {
      return NextResponse.json([]);
    }
    
    const users = result[0].values.map(row => ({
      id: row[0] as number,
      username: row[1] as string,
      display_name: row[2] as string,
      avatar_url: row[3] as string | null,
      balance: row[4] as number,
    }));
    
    return NextResponse.json(users);
  } catch (error) {
    console.error('Get users error:', error);
    return NextResponse.json({ error: 'ユーザー取得に失敗しました' }, { status: 500 });
  }
}

// コイン付与
export async function POST(request: NextRequest) {
  try {
    const token = request.headers.get('X-Admin-Token');
    if (!token || !verifyAdminToken(token)) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }
    
    const { userId, amount, reason } = await request.json();
    
    if (!userId || typeof userId !== 'number') {
      return NextResponse.json({ error: 'ユーザーIDが必要です' }, { status: 400 });
    }
    
    if (!amount || typeof amount !== 'number' || amount <= 0) {
      return NextResponse.json({ error: '有効な金額を指定してください' }, { status: 400 });
    }
    
    if (amount > 1000000) {
      return NextResponse.json({ error: '一度に付与できるのは100万コインまでです' }, { status: 400 });
    }
    
    const db = await getDb();
    
    // ユーザー存在確認
    const userCheck = db.exec('SELECT id, username FROM users WHERE id = ?', [userId]);
    if (userCheck.length === 0 || userCheck[0].values.length === 0) {
      return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
    }
    
    const username = userCheck[0].values[0][1] as string;
    
    // コイン付与
    const description = reason || '管理者からの付与';
    const wallet = await addCoins(userId, amount, TRANSACTION_TYPES.ADMIN_GRANT, description);
    
    return NextResponse.json({
      success: true,
      message: `${username}に${amount}コインを付与しました`,
      newBalance: wallet.balance,
    });
  } catch (error) {
    console.error('Grant coins error:', error);
    return NextResponse.json({ error: 'コイン付与に失敗しました' }, { status: 500 });
  }
}

// 経済リセット（全員一律100コインに）
export async function PUT(request: NextRequest) {
  try {
    const token = request.headers.get('X-Admin-Token');
    if (!token || !verifyAdminToken(token)) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }
    
    const { resetAmount = 100 } = await request.json();
    
    if (typeof resetAmount !== 'number' || resetAmount < 0) {
      return NextResponse.json({ error: '有効なリセット金額を指定してください' }, { status: 400 });
    }
    
    const db = await getDb();
    const { saveDb } = await import('@/lib/db');
    
    // 全ユーザーのウォレットを取得
    const usersResult = db.exec('SELECT id FROM users');
    if (usersResult.length === 0) {
      return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
    }
    
    const userIds = usersResult[0].values.map(row => row[0] as number);
    let resetCount = 0;
    
    for (const userId of userIds) {
      // ウォレットが存在するか確認
      const walletCheck = db.exec('SELECT id FROM wallets WHERE user_id = ?', [userId]);
      
      if (walletCheck.length > 0 && walletCheck[0].values.length > 0) {
        // 既存のウォレットを更新
        db.run('UPDATE wallets SET balance = ? WHERE user_id = ?', [resetAmount, userId]);
      } else {
        // ウォレットを作成
        db.run('INSERT INTO wallets (user_id, balance) VALUES (?, ?)', [userId, resetAmount]);
      }
      resetCount++;
    }
    
    // トランザクション履歴をクリア（オプション）
    db.run('DELETE FROM transactions');
    
    await saveDb();
    
    return NextResponse.json({
      success: true,
      message: `${resetCount}人のユーザーの残高を${resetAmount}コインにリセットしました`,
      resetCount,
      resetAmount,
    });
  } catch (error) {
    console.error('Economy reset error:', error);
    return NextResponse.json({ error: '経済リセットに失敗しました' }, { status: 500 });
  }
}

// コイン没収
export async function DELETE(request: NextRequest) {
  try {
    const token = request.headers.get('X-Admin-Token');
    if (!token || !verifyAdminToken(token)) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }
    
    const { userId, amount, reason } = await request.json();
    
    if (!userId || typeof userId !== 'number') {
      return NextResponse.json({ error: 'ユーザーIDが必要です' }, { status: 400 });
    }
    
    if (!amount || typeof amount !== 'number' || amount <= 0) {
      return NextResponse.json({ error: '有効な金額を指定してください' }, { status: 400 });
    }
    
    const db = await getDb();
    
    // ユーザー存在確認
    const userCheck = db.exec('SELECT id, username FROM users WHERE id = ?', [userId]);
    if (userCheck.length === 0 || userCheck[0].values.length === 0) {
      return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
    }
    
    const username = userCheck[0].values[0][1] as string;
    
    // コイン没収
    const { confiscateCoins } = await import('@/lib/models/wallet/core');
    const description = reason || '管理者による没収';
    const result = await confiscateCoins(userId, amount, description);
    
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    
    return NextResponse.json({
      success: true,
      message: `${username}から${amount}コインを没収しました`,
      newBalance: result.wallet?.balance || 0,
    });
  } catch (error) {
    console.error('Confiscate coins error:', error);
    return NextResponse.json({ error: 'コイン没収に失敗しました' }, { status: 500 });
  }
}
