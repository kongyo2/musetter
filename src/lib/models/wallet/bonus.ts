import { getDb, saveDb } from "../../db";
import { COIN_REWARDS, TRANSACTION_TYPES } from "../../db/schema-economy";

function formatJstDate(base: Date): string {
  const jst = new Date(base.getTime() + 9 * 60 * 60 * 1000);
  const year = jst.getUTCFullYear();
  const month = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const day = String(jst.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getJSTToday(): string {
  return formatJstDate(new Date());
}

function getJSTYesterday(): string {
  return formatJstDate(new Date(Date.now() - 24 * 60 * 60 * 1000));
}

export async function hasDailyBonusClaimed(userId: number): Promise<boolean> {
  const db = await getDb();
  const today = getJSTToday();

  const result = db.exec(`SELECT id FROM daily_bonuses WHERE user_id = ? AND claimed_date = ?`, [
    userId,
    today,
  ]);

  return result.length > 0 && result[0].values.length > 0;
}

export async function claimDailyBonus(userId: number): Promise<{
  success: boolean;
  amount?: number;
  daily_amount?: number;
  weekly_bonus?: number;
  streak?: number;
  error?: string;
}> {
  const db = await getDb();
  const today = getJSTToday();

  const yesterdayStr = getJSTYesterday();
  const yesterdayBonus = db.exec(
    `SELECT streak FROM daily_bonuses WHERE user_id = ? AND claimed_date = ?`,
    [userId, yesterdayStr],
  );

  let streak = 1;
  if (yesterdayBonus.length > 0 && yesterdayBonus[0].values.length > 0) {
    streak = (yesterdayBonus[0].values[0][0] as number) + 1;
  }

  const amount =
    COIN_REWARDS.DAILY_LOGIN + Math.min((streak - 1) * COIN_REWARDS.DAILY_STREAK_BONUS, 20);
  const weeklyBonus = streak % 7 === 0 ? COIN_REWARDS.WEEKLY_STREAK_BONUS : 0;
  const totalAmount = amount + weeklyBonus;

  db.run("BEGIN IMMEDIATE");
  try {
    db.run(
      `INSERT OR IGNORE INTO daily_bonuses (user_id, streak, amount, claimed_date) VALUES (?, ?, ?, ?)`,
      [userId, streak, totalAmount, today],
    );

    const changesResult = db.exec(`SELECT changes()`);
    const rowsInserted =
      changesResult.length > 0 && changesResult[0].values.length > 0
        ? (changesResult[0].values[0][0] as number)
        : 0;

    if (rowsInserted === 0) {
      db.run("ROLLBACK");
      return { success: false, error: "本日のボーナスは既に受け取り済みです" };
    }

    const description =
      streak > 1 ? `デイリーボーナス (${streak}日連続)` : "デイリーボーナス (1日目)";

    const walletResult = db.exec(`SELECT * FROM wallets WHERE user_id = ?`, [userId]);
    let currentBalance = 0;

    if (walletResult.length > 0 && walletResult[0].values.length > 0) {
      const cols = walletResult[0].columns;
      const balanceIdx = cols.indexOf("balance");
      currentBalance = walletResult[0].values[0][balanceIdx] as number;
    } else {
      db.run(
        `INSERT INTO wallets (user_id, balance, locked_balance, total_earned) VALUES (?, ?, ?, ?)`,
        [userId, COIN_REWARDS.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS, COIN_REWARDS.SIGNUP_BONUS],
      );
      db.run(
        `INSERT INTO transactions (user_id, type, amount, balance_after, description) VALUES (?, ?, ?, ?, ?)`,
        [
          userId,
          TRANSACTION_TYPES.SIGNUP_BONUS,
          COIN_REWARDS.SIGNUP_BONUS,
          COIN_REWARDS.SIGNUP_BONUS,
          "新規登録ボーナス",
        ],
      );
      currentBalance = COIN_REWARDS.SIGNUP_BONUS;
    }

    const updateResult = db.exec(
      `UPDATE wallets SET balance = balance + ?, locked_balance = COALESCE(locked_balance,0) + ?, total_earned = total_earned + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? RETURNING balance`,
      [totalAmount, totalAmount, totalAmount, userId],
    );
    const newBalance =
      updateResult.length > 0 && updateResult[0].values.length > 0
        ? (updateResult[0].values[0][0] as number)
        : currentBalance + totalAmount;

    db.run(
      `INSERT INTO transactions (user_id, type, amount, balance_after, description)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, TRANSACTION_TYPES.DAILY_BONUS, amount, newBalance - weeklyBonus, description],
    );
    if (weeklyBonus > 0) {
      db.run(
        `INSERT INTO transactions (user_id, type, amount, balance_after, description)
         VALUES (?, ?, ?, ?, ?)`,
        [
          userId,
          TRANSACTION_TYPES.WEEKLY_STREAK_BONUS,
          weeklyBonus,
          newBalance,
          `週間連続ボーナス (${streak}日連続)`,
        ],
      );
    }

    db.run("COMMIT");
  } catch (error) {
    try {
      db.run("ROLLBACK");
    } catch {}
    throw error;
  }

  await saveDb();

  return {
    success: true,
    amount: totalAmount,
    daily_amount: amount,
    weekly_bonus: weeklyBonus,
    streak,
  };
}
