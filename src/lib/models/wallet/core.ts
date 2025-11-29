/**
 * ウォレット基本操作
 */

import { getDb, saveDb } from '../../db';
import { COIN_REWARDS, TRANSACTION_TYPES } from '../../db/schema-economy';
import { Wallet, Transaction } from './types';

// ウォレット取得または作成
export async function getOrCreateWallet(userId: number): Promise<Wallet> {
  const db = await getDb();
  
  const existing = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
  if (existing.length > 0 && existing[0].values.length > 0) {
    const row = existing[0].values[0];
    const cols = existing[0].columns;
    const wallet: Record<string, unknown> = {};
    cols.forEach((col, i) => wallet[col] = row[i]);
    return wallet as unknown as Wallet;
  }

  db.run(
    `INSERT INTO wallets (user_id, balance, total_earned) VALUES (?, ?, ?)`,
    [userId, COIN_REWARDS.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS]
  );
  
  const newWallet = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
  const row = newWallet[0].values[0];
  const cols = newWallet[0].columns;
  const wallet: Record<string, unknown> = {};
  cols.forEach((col, i) => wallet[col] = row[i]);

  await addTransaction(userId, TRANSACTION_TYPES.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS, 
    wallet.balance as number, '新規登録ボーナス');
  
  await saveDb();
  return wallet as unknown as Wallet;
}

// 残高取得
export async function getBalance(userId: number): Promise<number> {
  const wallet = await getOrCreateWallet(userId);
  return wallet.balance;
}

// 取引記録追加
export async function addTransaction(
  userId: number,
  type: string,
  amount: number,
  balanceAfter: number,
  description: string,
  relatedUserId?: number,
  relatedPostId?: number
): Promise<void> {
  const db = await getDb();
  db.run(
    `INSERT INTO transactions (user_id, type, amount, balance_after, description, related_user_id, related_post_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, type, amount, balanceAfter, description, relatedUserId || null, relatedPostId || null]
  );
}


// コイン追加
export async function addCoins(
  userId: number, 
  amount: number, 
  type: string, 
  description: string,
  relatedUserId?: number,
  relatedPostId?: number
): Promise<Wallet> {
  const db = await getDb();
  const wallet = await getOrCreateWallet(userId);
  
  const newBalance = wallet.balance + amount;
  
  db.run(
    `UPDATE wallets SET balance = ?, total_earned = total_earned + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    [newBalance, amount, userId]
  );
  
  await addTransaction(userId, type, amount, newBalance, description, relatedUserId, relatedPostId);
  await saveDb();
  
  return { ...wallet, balance: newBalance, total_earned: wallet.total_earned + amount };
}

// コイン消費
export async function spendCoins(
  userId: number, 
  amount: number, 
  type: string, 
  description: string,
  relatedUserId?: number,
  relatedPostId?: number
): Promise<{ success: boolean; wallet?: Wallet; error?: string }> {
  const db = await getDb();
  const wallet = await getOrCreateWallet(userId);
  
  if (wallet.balance < amount) {
    return { success: false, error: '残高が不足しています' };
  }
  
  const newBalance = wallet.balance - amount;
  
  db.run(
    `UPDATE wallets SET balance = ?, total_spent = total_spent + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    [newBalance, amount, userId]
  );
  
  await addTransaction(userId, type, -amount, newBalance, description, relatedUserId, relatedPostId);
  await saveDb();
  
  return { 
    success: true, 
    wallet: { ...wallet, balance: newBalance, total_spent: wallet.total_spent + amount } 
  };
}

// 取引履歴取得
export async function getTransactions(userId: number, limit = 50, offset = 0): Promise<Transaction[]> {
  const db = await getDb();
  const result = db.exec(
    `SELECT t.*, u.username as related_username, u.display_name as related_display_name
     FROM transactions t
     LEFT JOIN users u ON t.related_user_id = u.id
     WHERE t.user_id = ?
     ORDER BY t.created_at DESC
     LIMIT ? OFFSET ?`,
    [userId, limit, offset]
  );
  
  if (result.length === 0) return [];
  
  return result[0].values.map(row => {
    const obj: Record<string, unknown> = {};
    result[0].columns.forEach((col, i) => obj[col] = row[i]);
    return obj as unknown as Transaction;
  });
}

// ランキング取得
export async function getWalletRanking(limit = 10): Promise<Array<Wallet & { username: string; display_name: string; avatar_url: string }>> {
  const db = await getDb();
  const result = db.exec(
    `SELECT w.*, u.username, u.display_name, u.avatar_url
     FROM wallets w
     JOIN users u ON w.user_id = u.id
     ORDER BY w.balance DESC
     LIMIT ?`,
    [limit]
  );
  
  if (result.length === 0) return [];
  
  return result[0].values.map(row => {
    const obj: Record<string, unknown> = {};
    result[0].columns.forEach((col, i) => obj[col] = row[i]);
    return obj as unknown as Wallet & { username: string; display_name: string; avatar_url: string };
  });
}

// 今日の特定タイプの報酬回数を取得（日次制限用）
export async function getTodayRewardCount(userId: number, type: string): Promise<number> {
  const db = await getDb();
  // JST（UTC+9）で今日の開始時刻と終了時刻を計算
  const now = new Date();
  const jstOffset = 9 * 60 * 60 * 1000;
  const jstNow = new Date(now.getTime() + jstOffset);
  const todayStr = jstNow.toISOString().split('T')[0];
  
  // JSTの今日の開始時刻（UTC表記）
  const todayStartUTC = new Date(todayStr + 'T00:00:00+09:00').toISOString();
  const todayEndUTC = new Date(todayStr + 'T23:59:59+09:00').toISOString();
  
  const result = db.exec(
    `SELECT COUNT(*) as count FROM transactions 
     WHERE user_id = ? AND type = ? AND amount > 0
     AND created_at >= ? AND created_at <= ?`,
    [userId, type, todayStartUTC, todayEndUTC]
  );
  
  if (result.length === 0 || result[0].values.length === 0) return 0;
  return result[0].values[0][0] as number;
}

// 特定の報酬を既に受け取ったかチェック（フォロー報酬の重複防止など）
export async function hasReceivedReward(
  userId: number,
  type: string,
  relatedUserId?: number,
  relatedPostId?: number
): Promise<boolean> {
  const db = await getDb();
  
  let query = `SELECT id FROM transactions WHERE user_id = ? AND type = ?`;
  const params: (number | string)[] = [userId, type];
  
  if (relatedUserId !== undefined) {
    query += ` AND related_user_id = ?`;
    params.push(relatedUserId);
  }
  
  if (relatedPostId !== undefined) {
    query += ` AND related_post_id = ?`;
    params.push(relatedPostId);
  }
  
  query += ` LIMIT 1`;
  
  const result = db.exec(query, params);
  return result.length > 0 && result[0].values.length > 0;
}

// コイン没収（管理者用）
export async function confiscateCoins(
  userId: number, 
  amount: number, 
  description: string
): Promise<{ success: boolean; wallet?: Wallet; error?: string }> {
  const db = await getDb();
  const wallet = await getOrCreateWallet(userId);
  
  // 没収額が残高を超える場合は全額没収
  const actualAmount = Math.min(amount, wallet.balance);
  
  if (actualAmount <= 0) {
    return { success: false, error: '没収するコインがありません' };
  }
  
  const newBalance = wallet.balance - actualAmount;
  
  db.run(
    `UPDATE wallets SET balance = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    [newBalance, userId]
  );
  
  await addTransaction(userId, TRANSACTION_TYPES.ADMIN_CONFISCATE, -actualAmount, newBalance, description);
  await saveDb();
  
  return { 
    success: true, 
    wallet: { ...wallet, balance: newBalance },
  };
}
