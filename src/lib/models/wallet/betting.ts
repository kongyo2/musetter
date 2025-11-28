/**
 * ベット機能
 */

import { getDb, saveDb } from '../../db';
import { Bet, BetWithDetails } from './types';
import { addCoins, spendCoins } from './core';

// ベットを作成
export async function placeBet(
  userId: number,
  postId: number,
  amount: number,
  targetLikes: number,
  multiplier: number
): Promise<{ success: boolean; bet?: Bet; error?: string }> {
  const { BET_CONFIG, TRANSACTION_TYPES } = await import('../../db/schema-economy');
  
  if (amount < BET_CONFIG.MIN_BET || amount > BET_CONFIG.MAX_BET) {
    return { success: false, error: `ベット額は${BET_CONFIG.MIN_BET}〜${BET_CONFIG.MAX_BET}コインの範囲で指定してください` };
  }

  const db = await getDb();
  
  const postResult = db.exec(`SELECT user_id, likes_count FROM posts WHERE id = ?`, [postId]);
  if (postResult.length === 0 || postResult[0].values.length === 0) {
    return { success: false, error: '投稿が見つかりません' };
  }
  
  const postOwnerId = postResult[0].values[0][0] as number;
  if (postOwnerId === userId) {
    return { success: false, error: '自分の投稿にはベットできません' };
  }

  const existingBet = db.exec(
    `SELECT id FROM bets WHERE user_id = ? AND post_id = ? AND status = 'active'`,
    [userId, postId]
  );
  if (existingBet.length > 0 && existingBet[0].values.length > 0) {
    return { success: false, error: 'この投稿には既にベットしています' };
  }

  const spendResult = await spendCoins(
    userId, amount, TRANSACTION_TYPES.BET_PLACED,
    `ベット: ${amount}HMC (目標${targetLikes}いいね)`, undefined, postId
  );
  
  if (!spendResult.success) {
    return { success: false, error: spendResult.error };
  }

  const expiresAt = new Date();
  expiresAt.setHours(expiresAt.getHours() + BET_CONFIG.DURATION_HOURS);
  
  db.run(
    `INSERT INTO bets (user_id, post_id, amount, target_likes, multiplier, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, postId, amount, targetLikes, multiplier, expiresAt.toISOString()]
  );
  
  await saveDb();
  
  const newBet = db.exec(`SELECT * FROM bets WHERE user_id = ? AND post_id = ? ORDER BY id DESC LIMIT 1`, [userId, postId]);
  if (newBet.length > 0 && newBet[0].values.length > 0) {
    const row = newBet[0].values[0];
    const cols = newBet[0].columns;
    const bet: Record<string, unknown> = {};
    cols.forEach((col, i) => bet[col] = row[i]);
    return { success: true, bet: bet as unknown as Bet };
  }
  
  return { success: true };
}


// ベットを精算
export async function settleBets(): Promise<{ settled: number; won: number; lost: number }> {
  const { TRANSACTION_TYPES } = await import('../../db/schema-economy');
  const db = await getDb();
  
  let settled = 0, won = 0, lost = 0;
  
  const activeBets = db.exec(`
    SELECT b.*, p.likes_count 
    FROM bets b
    JOIN posts p ON b.post_id = p.id
    WHERE b.status = 'active' AND b.expires_at <= datetime('now')
  `);
  
  if (activeBets.length === 0 || activeBets[0].values.length === 0) {
    return { settled, won, lost };
  }
  
  for (const row of activeBets[0].values) {
    const cols = activeBets[0].columns;
    const bet: Record<string, unknown> = {};
    cols.forEach((col, i) => bet[col] = row[i]);
    
    const betId = bet.id as number;
    const userId = bet.user_id as number;
    const amount = bet.amount as number;
    const targetLikes = bet.target_likes as number;
    const multiplier = bet.multiplier as number;
    const likesCount = bet.likes_count as number;
    const postId = bet.post_id as number;
    
    if (likesCount >= targetLikes) {
      const payout = Math.floor(amount * multiplier);
      await addCoins(userId, payout, TRANSACTION_TYPES.BET_WON, 
        `ベット勝利！ ${amount}HMC → ${payout}HMC (${multiplier}倍)`, undefined, postId);
      
      db.run(`UPDATE bets SET status = 'won', payout = ?, settled_at = CURRENT_TIMESTAMP WHERE id = ?`, [payout, betId]);
      won++;
    } else {
      db.run(`UPDATE bets SET status = 'lost', settled_at = CURRENT_TIMESTAMP WHERE id = ?`, [betId]);
      lost++;
    }
    settled++;
  }
  
  await saveDb();
  return { settled, won, lost };
}

// ユーザーのベット履歴を取得
export async function getUserBets(userId: number, status?: string): Promise<BetWithDetails[]> {
  const db = await getDb();
  
  let query = `
    SELECT b.*, p.content as post_content, p.likes_count as post_likes, u.username
    FROM bets b
    JOIN posts p ON b.post_id = p.id
    JOIN users u ON p.user_id = u.id
    WHERE b.user_id = ?
  `;
  const params: (number | string)[] = [userId];
  
  if (status) {
    query += ` AND b.status = ?`;
    params.push(status);
  }
  
  query += ` ORDER BY b.created_at DESC`;
  
  const result = db.exec(query, params);
  if (result.length === 0) return [];
  
  return result[0].values.map(row => {
    const obj: Record<string, unknown> = {};
    result[0].columns.forEach((col, i) => obj[col] = row[i]);
    return obj as unknown as BetWithDetails;
  });
}

// 投稿のベット情報を取得
export async function getPostBets(postId: number): Promise<{ totalBets: number; totalAmount: number }> {
  const db = await getDb();
  const result = db.exec(
    `SELECT COUNT(*) as count, COALESCE(SUM(amount), 0) as total FROM bets WHERE post_id = ? AND status = 'active'`,
    [postId]
  );
  
  if (result.length === 0 || result[0].values.length === 0) {
    return { totalBets: 0, totalAmount: 0 };
  }
  
  return {
    totalBets: result[0].values[0][0] as number,
    totalAmount: result[0].values[0][1] as number,
  };
}
