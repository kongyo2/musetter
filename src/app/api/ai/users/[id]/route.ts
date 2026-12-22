import { need, one, read, rows, uid, USER_COLUMNS, userDecor, users } from "@/lib/ai";
import { getDecorationCollection } from "@/lib/models/shop";
import { expireStaleBlueBadges } from "@/lib/models/verification";
import { isBlockedBetween, isSuspendedUser } from "@/lib/privacy";

import { verification } from "../../verification";
import { viewed } from "./viewed";

export const GET = read(
  120,
  (u, _, id) => {
    need(!isBlockedBetween(u, id), "このアカウントは表示できません", 403);
    need(!isSuspendedUser(id), "ユーザーが見つかりません", 404);
    expireStaleBlueBadges();
    const [user] = users(
        `SELECT ${USER_COLUMNS}, COALESCE(is_private,0) AS is_private, ${userDecor("users")} FROM users WHERE id = ?`,
        id,
      ),
      counts = one(
        "SELECT (SELECT COUNT(*) FROM follows WHERE follower_id = ?1) AS following_count, (SELECT COUNT(*) FROM follows WHERE following_id = ?1) AS followers_count, (SELECT COUNT(*) FROM posts WHERE user_id = ?1 AND (is_published = 1 OR is_published IS NULL)) AS posts_count, EXISTS(SELECT 1 FROM follows WHERE follower_id = ?2 AND following_id = ?1) AS is_following, EXISTS(SELECT 1 FROM follows WHERE follower_id = ?1 AND following_id = ?2) AS is_followed_by, EXISTS(SELECT 1 FROM user_blocks WHERE user_id = ?2 AND blocked_user_id = ?1) AS is_blocked, EXISTS(SELECT 1 FROM user_mutes WHERE user_id = ?2 AND muted_user_id = ?1) AS is_muted",
        id,
        u,
      );
    viewed(u, id);
    return {
      user,
      ...counts,
      verification: verification(id) ?? null,
      gifts_received: rows(
        "SELECT item_id, COUNT(*) AS count FROM shop_gifts WHERE receiver_id = ? GROUP BY item_id",
        id,
      ),
      decoration_collection: getDecorationCollection(id),
    };
  },
  uid,
);
