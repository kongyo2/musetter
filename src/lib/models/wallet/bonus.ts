/**
 * ボーナス機能
 */

import { getDb, saveDb } from '../../db';
import { COIN_REWARDS, TRANSACTION_TYPES } from '../../db/schema-economy';
import { addCoins } from './core';

// デイリーボーナス取得
export async function claimDailyBonus(userId: number): Promise<{ success: boolean; amount?: number; streak?: number; error?: string }> {
  const db = await getDb();
  
  const lastBonus = db.exec(
    `SELECT * FROM daily_bonuses WHERE user_id = ? ORDER BY claimed_at DESC LIMIT 1`,
    [userId]
  );
  
  const now = new Date();
  const today = now.toISOString().split('T')[0];
  
  if (lastBonus.length > 0 && lastBonus[0].values.length > 0) {
    const row = lastBonus[0].values[0];
    const cols = lastBonus[0].columns;
    const lastClaim: Record<string, unknown> = {};
    cols.forEach((col, i) => lastClaim[col] = row[i]);
    
    const lastClaimDate = new Date(lastClaim.claimed_at as string).toISOString().split('T')[0];
    
    if (lastClaimDate === today) {
      return { success: false, error: '本日のボーナスは既に受け取り済みです' };
    }
    
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];
    
    let streak = 1;
    if (lastClaimDate === yesterdayStr) {
      streak = (lastClaim.streak as number) + 1;
    }
    
    const amount = COIN_REWARDS.DAILY_LOGIN + (streak - 1) * COIN_REWARDS.DAILY_STREAK_BONUS;
    
    await addCoins(userId, amount, TRANSACTION_TYPES.DAILY_BONUS, 
      `デイリーボーナス (${streak}日連続)`);
    
    db.run(
      `INSERT INTO daily_bonuses (user_id, streak, amount) VALUES (?, ?, ?)`,
      [userId, streak, amount]
    );
    
    await saveDb();
    return { success: true, amount, streak };
  }
  
  const amount = COIN_REWARDS.DAILY_LOGIN;
  await addCoins(userId, amount, TRANSACTION_TYPES.DAILY_BONUS, 'デイリーボーナス (1日目)');
  
  db.run(
    `INSERT INTO daily_bonuses (user_id, streak, amount) VALUES (?, ?, ?)`,
    [userId, 1, amount]
  );
  
  await saveDb();
  return { success: true, amount, streak: 1 };
}
