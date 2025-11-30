/**
 * ボーナス機能
 */

import { getDb, saveDb } from '../../db';
import { COIN_REWARDS, TRANSACTION_TYPES } from '../../db/schema-economy';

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

// デイリーボーナス取得
export async function claimDailyBonus(userId: number): Promise<{ success: boolean; amount?: number; streak?: number; error?: string }> {
  const db = await getDb();
  const today = getJSTToday();
  
  try {
    // 先に今日のボーナスが既に受け取り済みかチェック
    const existingBonus = db.exec(
      `SELECT id FROM daily_bonuses WHERE user_id = ? AND claimed_date = ?`,
      [userId, today]
    );
    
    if (existingBonus.length > 0 && existingBonus[0].values.length > 0) {
      return { success: false, error: '本日のボーナスは既に受け取り済みです' };
    }
    
    // 今日のボーナスを挿入（ユニーク制約で重複防止）
    // streak=1, amount=基本額で仮挿入し、後で更新する
    const baseAmount = COIN_REWARDS.DAILY_LOGIN;
    
    db.run(
      `INSERT INTO daily_bonuses (user_id, streak, amount, claimed_date) VALUES (?, 1, ?, ?)`,
      [userId, baseAmount, today]
    );
    
    // 挿入成功 - 連続ログイン日数を計算して更新
    const yesterdayStr = getJSTYesterday();
    const yesterdayBonus = db.exec(
      `SELECT streak FROM daily_bonuses WHERE user_id = ? AND claimed_date = ?`,
      [userId, yesterdayStr]
    );
    
    let streak = 1;
    if (yesterdayBonus.length > 0 && yesterdayBonus[0].values.length > 0) {
      streak = (yesterdayBonus[0].values[0][0] as number) + 1;
    }
    
    const amount = COIN_REWARDS.DAILY_LOGIN + (streak - 1) * COIN_REWARDS.DAILY_STREAK_BONUS;
    
    // 正しいstreak と amount で更新
    db.run(
      `UPDATE daily_bonuses SET streak = ?, amount = ? WHERE user_id = ? AND claimed_date = ?`,
      [streak, amount, userId, today]
    );
    
    // コイン付与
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
    
    await saveDb();
    
    return { success: true, amount, streak };
    
  } catch (error) {
    // エラー時は挿入したボーナス記録を削除（ロールバック代わり）
    try {
      db.run(
        `DELETE FROM daily_bonuses WHERE user_id = ? AND claimed_date = ?`,
        [userId, today]
      );
      await saveDb();
    } catch {
      // 削除失敗は無視
    }
    throw error;
  }
}
