/**
 * ボーナス機能
 */

import { getDb, saveDb } from '../../db';
import { COIN_REWARDS, TRANSACTION_TYPES } from '../../db/schema-economy';
import { addCoins } from './core';

// JSTで今日の日付を取得（YYYY-MM-DD形式）
function getJSTToday(): string {
  const now = new Date();
  // UTCからJSTへ変換（UTC+9）
  const jstTime = now.getTime() + (now.getTimezoneOffset() * 60 * 1000) + (9 * 60 * 60 * 1000);
  const jstDate = new Date(jstTime);
  const year = jstDate.getFullYear();
  const month = String(jstDate.getMonth() + 1).padStart(2, '0');
  const day = String(jstDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// JSTで昨日の日付を取得（YYYY-MM-DD形式）
function getJSTYesterday(): string {
  const now = new Date();
  // UTCからJSTへ変換（UTC+9）して1日引く
  const jstTime = now.getTime() + (now.getTimezoneOffset() * 60 * 1000) + (9 * 60 * 60 * 1000) - (24 * 60 * 60 * 1000);
  const jstDate = new Date(jstTime);
  const year = jstDate.getFullYear();
  const month = String(jstDate.getMonth() + 1).padStart(2, '0');
  const day = String(jstDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// 今日のボーナスが受け取り済みかチェック
export async function hasDailyBonusClaimed(userId: number): Promise<boolean> {
  const db = await getDb();
  const today = getJSTToday();
  
  // claimed_dateカラムで直接チェック（ユニーク制約と一致）
  const result = db.exec(
    `SELECT id FROM daily_bonuses WHERE user_id = ? AND claimed_date = ?`,
    [userId, today]
  );
  
  return result.length > 0 && result[0].values.length > 0;
}

// 日時文字列をJSTの日付文字列に変換（YYYY-MM-DD形式）
function toJSTDateString(dateStr: string): string {
  const date = new Date(dateStr);
  // UTCからJSTへ変換（UTC+9）
  const jstTime = date.getTime() + (date.getTimezoneOffset() * 60 * 1000) + (9 * 60 * 60 * 1000);
  const jstDate = new Date(jstTime);
  const year = jstDate.getFullYear();
  const month = String(jstDate.getMonth() + 1).padStart(2, '0');
  const day = String(jstDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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
      // claimed_dateカラムで直接チェック（ユニーク制約と一致）
      const alreadyClaimed = db.exec(
        `SELECT id FROM daily_bonuses WHERE user_id = ? AND claimed_date = ?`,
        [userId, today]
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
      
      // ボーナス記録を挿入（重複防止のため）
      // claimed_dateにユニーク制約があるため、同じ日に2回挿入しようとするとエラーになる
      // INSERT OR IGNOREを使用し、挿入されたかをgetRowsModified()で確認
      db.run(
        `INSERT OR IGNORE INTO daily_bonuses (user_id, streak, amount, claimed_date) VALUES (?, ?, ?, ?)`,
        [userId, streak, amount, today]
      );
      
      // 挿入が成功したか確認（0なら重複で挿入されなかった）
      const rowsModified = db.getRowsModified();
      if (rowsModified === 0) {
        db.run('ROLLBACK');
        return { success: false, error: '本日のボーナスは既に受け取り済みです' };
      }
      
      // コイン付与もトランザクション内で実行
      const description = streak > 1 ? `デイリーボーナス (${streak}日連続)` : 'デイリーボーナス (1日目)';
      
      // ウォレット取得
      const walletResult = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
      let currentBalance = 0;
      
      if (walletResult.length > 0 && walletResult[0].values.length > 0) {
        const cols = walletResult[0].columns;
        const balanceIdx = cols.indexOf('balance');
        currentBalance = walletResult[0].values[0][balanceIdx] as number;
      } else {
        // ウォレットがない場合は作成
        db.run(
          `INSERT INTO wallets (user_id, balance, total_earned) VALUES (?, ?, ?)`,
          [userId, COIN_REWARDS.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS]
        );
        currentBalance = COIN_REWARDS.SIGNUP_BONUS;
      }
      
      const newBalance = currentBalance + amount;
      
      // ウォレット更新
      db.run(
        `UPDATE wallets SET balance = ?, total_earned = total_earned + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        [newBalance, amount, userId]
      );
      
      // 取引記録追加
      db.run(
        `INSERT INTO transactions (user_id, type, amount, balance_after, description)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, TRANSACTION_TYPES.DAILY_BONUS, amount, newBalance, description]
      );
      
      db.run('COMMIT');
      await saveDb();
      
      return { success: true, amount, streak };
      
    } catch (error) {
      try {
        db.run('ROLLBACK');
      } catch {
        // ロールバック失敗は無視
      }
      throw error;
    }
  } finally {
    processingUsers.delete(userId);
  }
}
