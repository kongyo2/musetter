/**
 * 送金・チップ機能
 */

import { getDb, saveDb } from '../../db';
import { COIN_REWARDS, TRANSACTION_TYPES } from '../../db/schema-economy';
import { addCoins, spendCoins } from './core';

// 送金
export async function transferCoins(
  senderId: number,
  receiverId: number,
  amount: number,
  message?: string
): Promise<{ success: boolean; error?: string }> {
  if (amount < COIN_REWARDS.MIN_TRANSFER || amount > COIN_REWARDS.MAX_TRANSFER) {
    return { success: false, error: `送金額は${COIN_REWARDS.MIN_TRANSFER}〜${COIN_REWARDS.MAX_TRANSFER}コインの範囲で指定してください` };
  }
  
  if (senderId === receiverId) {
    return { success: false, error: '自分自身には送金できません' };
  }

  const db = await getDb();
  
  const spendResult = await spendCoins(
    senderId, amount, TRANSACTION_TYPES.TRANSFER_SENT,
    `送金: ${amount}ヒカマコイン`, receiverId
  );
  
  if (!spendResult.success) {
    return spendResult;
  }
  
  await addCoins(
    receiverId, amount, TRANSACTION_TYPES.TRANSFER_RECEIVED,
    `受取: ${amount}ヒカマコイン`, senderId
  );
  
  db.run(
    `INSERT INTO transfers (sender_id, receiver_id, amount, message) VALUES (?, ?, ?, ?)`,
    [senderId, receiverId, amount, message || null]
  );
  
  await saveDb();
  return { success: true };
}

// チップ（投げ銭）
export async function sendTip(
  senderId: number,
  receiverId: number,
  postId: number | null,
  amount: number,
  message?: string
): Promise<{ success: boolean; error?: string }> {
  if (amount < COIN_REWARDS.MIN_TIP || amount > COIN_REWARDS.MAX_TIP) {
    return { success: false, error: `チップは${COIN_REWARDS.MIN_TIP}〜${COIN_REWARDS.MAX_TIP}コインの範囲で指定してください` };
  }
  
  if (senderId === receiverId) {
    return { success: false, error: '自分自身にはチップを送れません' };
  }

  const db = await getDb();
  
  const spendResult = await spendCoins(
    senderId, amount, TRANSACTION_TYPES.TIP_SENT,
    `チップ送信: ${amount}ヒカマコイン`, receiverId, postId || undefined
  );
  
  if (!spendResult.success) {
    return spendResult;
  }
  
  await addCoins(
    receiverId, amount, TRANSACTION_TYPES.TIP_RECEIVED,
    `チップ受取: ${amount}ヒカマコイン`, senderId, postId || undefined
  );
  
  db.run(
    `INSERT INTO tips (sender_id, receiver_id, post_id, amount, message) VALUES (?, ?, ?, ?, ?)`,
    [senderId, receiverId, postId, amount, message || null]
  );
  
  await saveDb();
  return { success: true };
}
