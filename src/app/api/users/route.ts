import { decor, getDecorationCollection } from "@/lib/models/shop";
import { api, fail, need, one, rows } from "@/lib/open";
import { getViewerId, isBlockedBetween, isSuspendedUser } from "@/lib/privacy";

export const GET = api(
  "Error fetching users:",
  async (r, _, q) => {
    const username = q.get("username") || fail("Username parameter is required"),
      v = await getViewerId(r),
      user =
        one(
          `SELECT id, username, display_name, avatar_url, header_url, bio, location, website, is_verified, is_private, created_at, badge_label, risk_label, ${decor("users", "name_color", "avatar_frame", "badge_color", "title", "profile_theme")}, CASE WHEN id = ? THEN birth_date ELSE NULL END AS birth_date FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1`,
          v ?? -1,
          username,
        ) ?? fail("User not found", 404),
      { id } = user;
    if (v !== id) {
      need(!isBlockedBetween(v, id), "このアカウントは表示できません", 403);
      need(!isSuspendedUser(id), "User not found", 404);
    }
    return {
      ...user,
      gifts: rows(
        "SELECT item_id, COUNT(*) count FROM shop_gifts WHERE receiver_id = ? GROUP BY item_id",
        id,
      ),
      decoration_collection: getDecorationCollection(id),
    };
  },
  "Failed to fetch users",
);
