import { db, run, saveDb } from "../db";

let last = 0;
export const expireStaleBlueBadges = () => {
  if (Date.now() - last < 60000) return 0;
  last = Date.now();
  run(
    "UPDATE users SET is_verified = 0 WHERE is_verified = 1 AND COALESCE(is_admin, 0) = 0 AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = users.id AND s.type IN ('blue_badge', 'badge_gold', 'badge_gray', 'badge_purple', 'premium') AND datetime(s.expires_at) > datetime('now')) AND NOT EXISTS (SELECT 1 FROM user_verifications v WHERE v.user_id = users.id AND (v.expires_at IS NULL OR datetime(v.expires_at) > datetime('now')))",
  );
  const changed = db.getRowsModified();
  if (changed) saveDb();
  return changed;
};
