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

// デイリーボーナス取得
export async function claimDailyBonus(userId: number): Promise<{ success: boolean; amount?: number; streak?: number; error?: string }> {
  const db = await getDb();
  const today = getJSTToday();
  
  // 連続ログイン日数を先に計算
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
  
  // INSERT OR IGNORE でユニーク制約違反を無視して挿入を試みる
  // これにより、レースコンディションでも重複挿入を防げる
  db.run(
    `INSERT OR IGNORE INTO daily_bonuses (user_id, streak, amount, claimed_date) VALUES (?, ?, ?, ?)`,
    [userId, streak, amount, today]
  );
  
  // 挿入された行数をチェック（changes()で確認）
  const changesResult = db.exec(`SELECT changes()`);
  const rowsInserted = changesResult.length > 0 && changesResult[0].values.length > 0 
    ? changesResult[0].values[0][0] as number 
    : 0;
  
  // 挿入されなかった = 既に今日のボーナスを受け取り済み
  if (rowsInserted === 0) {
    return { success: false, error: '本日のボーナスは既に受け取り済みです' };
  }
  
  // 挿入成功 - コイン付与処理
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
}
