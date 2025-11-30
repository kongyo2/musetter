/**
 * ボーナス機能
 */

import { getDb, saveDb } from '../../db';
import { COIN_REWARDS, TRANSACTION_TYPES } from '../../db/schema-economy';
import { addCoins } from './core';

// JSTで今日の日付を取得
function getJSTToday(): string {
  const now = new Date();
  const jstOffset = 9 * 60 * 60 * 1000;
  const jstDate = new Date(now.getTime() + jstOffset);
  return jstDate.toISOString().split('T')[0];
}

// JSTで昨日の日付を取得
function getJSTYesterday(): string {
  const now = new Date();
  const jstOffset = 9 * 60 * 60 * 1000;
  const jstDate = new Date(now.getTime() + jstOffset - 24 * 60 * 60 * 1000);
  return jstDate.toISOString().split('T')[0];
}

// 今日のボーナスが受け取り済みかチェック
export async function hasDailyBonusClaimed(userId: number): Promise<boolean> {
  const db = await getDb();
  const today = getJSTToday();
  
  // JSTの今日の開始時刻と終了時刻をUTCで計算
  const todayStartUTC = new Date(`${today}T00:00:00+09:00`).toISOString();
  const todayEndUTC = new Date(`${today}T23:59:59.999+09:00`).toISOString();
  
  const result = db.exec(
    `SELECT id FROM daily_bonuses WHERE user_id = ? AND claimed_at >= ? AND claimed_at <= ?`,
    [userId, todayStartUTC, todayEndUTC]
  );
  
  return result.length > 0 && result[0].values.length > 0;
}

// 日時文字列をJSTの日付文字列に変換
function toJSTDateString(dateStr: string): string {
  const date = new Date(dateStr);
  const jstOffset = 9 * 60 * 60 * 1000;
  const jstDate = new Date(date.getTime() + jstOffset);
  return jstDate.toISOString().split('T')[0];
}

// 処理中のユーザーを追跡（レースコンディション防止）
const processingUsers = new Set<number>();

// デイリーボーナス取得
export async function claimDailyBonus(userId: number): Promise<{ success: boolean; amount?: number; streak?: number; error?: string }> {
  // 同一ユーザーの同時リクエストを防止
  if (processingUsers.has(userId)) {
    return { success: false, error: '処理中です。しばらくお待ちください' };
  }
  
  processingUsers.add(userId);
  
  try {
    const db = await getDb();
    const today = getJSTToday();
    
    // トランザクション内で重複チェックと挿入を行う
    db.run('BEGIN IMMEDIATE TRANSACTION');
    
    try {
      // 今日のボーナスが受け取り済みかチェック（トランザクション内で再確認）
      // JSTの今日の開始時刻と終了時刻をUTCで計算
      const todayStartUTC = new Date(`${today}T00:00:00+09:00`).toISOString();
      const todayEndUTC = new Date(`${today}T23:59:59.999+09:00`).toISOString();
      
      const alreadyClaimed = db.exec(
        `SELECT id FROM daily_bonuses WHERE user_id = ? AND claimed_at >= ? AND claimed_at <= ?`,
        [userId, todayStartUTC, todayEndUTC]
      );
      
      if (alreadyClaimed.length > 0 && alreadyClaimed[0].values.length > 0) {
        db.run('ROLLBACK');
        return { success: false, error: '本日のボーナスは既に受け取り済みです' };
      }
      
      const lastBonus = db.exec(
        `SELECT * FROM daily_bonuses WHERE user_id = ? ORDER BY claimed_at DESC LIMIT 1`,
        [userId]
      );
      
      let streak = 1;
      let amount = COIN_REWARDS.DAILY_LOGIN;
      
      if (lastBonus.length > 0 && lastBonus[0].values.length > 0) {
        const row = lastBonus[0].values[0];
        const cols = lastBonus[0].columns;
        const lastClaim: Record<string, unknown> = {};
        cols.forEach((col, i) => lastClaim[col] = row[i]);
        
        const lastClaimDate = toJSTDateString(lastClaim.claimed_at as string);
        const yesterdayStr = getJSTYesterday();
        
        if (lastClaimDate === yesterdayStr) {
          streak = (lastClaim.streak as number) + 1;
        }
        
        amount = COIN_REWARDS.DAILY_LOGIN + (streak - 1) * COIN_REWARDS.DAILY_STREAK_BONUS;
      }
      
      // ボーナス記録を先に挿入（重複防止のため）
      // claimed_dateにユニーク制約があるため、同じ日に2回挿入しようとするとエラーになる
      try {
        db.run(
          `INSERT INTO daily_bonuses (user_id, streak, amount, claimed_date) VALUES (?, ?, ?, ?)`,
          [userId, streak, amount, today]
        );
      } catch (insertError) {
        // ユニーク制約違反の場合は既に受け取り済み
        db.run('ROLLBACK');
        return { success: false, error: '本日のボーナスは既に受け取り済みです' };
      }
      
      db.run('COMMIT');
      
      // コイン付与（トランザクション外で実行）
      const description = streak > 1 ? `デイリーボーナス (${streak}日連続)` : 'デイリーボーナス (1日目)';
      await addCoins(userId, amount, TRANSACTION_TYPES.DAILY_BONUS, description);
      
      await saveDb();
      return { success: true, amount, streak };
      
    } catch (error) {
      db.run('ROLLBACK');
      throw error;
    }
  } finally {
    processingUsers.delete(userId);
  }
}
