import { getDb, saveDb } from "@/lib/db";

let lastExpireRun = 0;
export async function expireStaleBlueBadges(force = false): Promise<number> {
  if (!force && Date.now() - lastExpireRun < 60_000) return 0;
  lastExpireRun = Date.now();
  const db = await getDb();
  db.run(`
    UPDATE users SET is_verified = 0
    WHERE is_verified = 1
      AND COALESCE(is_admin, 0) = 0
      AND NOT EXISTS (
        SELECT 1 FROM subscriptions s
        WHERE s.user_id = users.id
          AND s.type IN ('blue_badge', 'badge_gold', 'badge_gray', 'badge_purple', 'premium')
          AND datetime(s.expires_at) > datetime('now')
      )
      AND NOT EXISTS (
        SELECT 1 FROM user_verifications v
        WHERE v.user_id = users.id
          AND (v.expires_at IS NULL OR datetime(v.expires_at) > datetime('now'))
      )
  `);
  const changed = db.getRowsModified();
  if (changed > 0) {
    await saveDb();
  }
  return changed;
}
