import { getDb, saveDb } from "../db";

export async function applyInviteBonus(
  inviteCode: string,
  newUserId: number,
): Promise<{ success: boolean; error?: string; bonus?: number }> {
  if (!inviteCode || !newUserId || Number.isNaN(newUserId)) {
    return { success: false, error: "招待コードとユーザーIDが必要です" };
  }

  const db = await getDb();

  const verifiedStmt = db.prepare("SELECT email_verified FROM users WHERE id = ?");
  verifiedStmt.bind([newUserId]);
  const isVerified = verifiedStmt.step() && verifiedStmt.get()[0] === 1;
  verifiedStmt.free();
  if (!isVerified) {
    return { success: false, error: "招待ボーナスの受け取りにはメールアドレスの確認が必要です" };
  }

  const inviterStmt = db.prepare(
    "SELECT id, username FROM users WHERE invite_code = ? AND id != ?",
  );
  inviterStmt.bind([inviteCode.toUpperCase(), newUserId]);
  if (!inviterStmt.step()) {
    inviterStmt.free();
    return { success: false, error: "無効な招待コードです" };
  }
  const inviterRow = inviterStmt.get();
  const inviterId = inviterRow[0] as number;
  inviterStmt.free();

  const checkStmt = db.prepare("SELECT invited_by FROM users WHERE id = ?");
  checkStmt.bind([newUserId]);
  let hasInvitedBy = false;
  if (checkStmt.step()) {
    const invitedBy = checkStmt.get()[0];
    hasInvitedBy = invitedBy !== null && invitedBy !== undefined;
  }
  checkStmt.free();
  if (hasInvitedBy) {
    return { success: false, error: "招待コードは既に使用済みです" };
  }

  db.run("UPDATE users SET invited_by = ? WHERE id = ?", [inviterId, newUserId]);
  db.run("UPDATE users SET invited_count = COALESCE(invited_count, 0) + 1 WHERE id = ?", [
    inviterId,
  ]);

  const { addCoins } = await import("@/lib/models/wallet");
  const { COIN_REWARDS, TRANSACTION_TYPES } = await import("@/lib/db/schema-economy");

  await addCoins(
    inviterId,
    COIN_REWARDS.INVITE_BONUS,
    TRANSACTION_TYPES.INVITE_BONUS,
    "友達招待ボーナス",
    undefined,
    undefined,
    { locked: true },
  );
  await addCoins(
    newUserId,
    COIN_REWARDS.INVITE_BONUS,
    TRANSACTION_TYPES.INVITE_BONUS,
    "招待コード使用ボーナス",
    undefined,
    undefined,
    { locked: true },
  );

  await saveDb();
  return { success: true, bonus: COIN_REWARDS.INVITE_BONUS };
}
