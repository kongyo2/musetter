import { run, saveDb, val } from "@/lib/ai";
import { isBlockedBetween } from "@/lib/privacy";

export const viewed = (u: number, id: number) => {
  const reason =
    u === id
      ? "self"
      : isBlockedBetween(u, id)
        ? "blocked"
        : val(
              "SELECT 1 FROM profile_views WHERE profile_user_id = ? AND viewer_user_id = ? AND viewed_at > datetime('now', '-1 hour')",
              id,
              u,
            )
          ? "recent"
          : undefined;
  if (!reason) {
    run("INSERT INTO profile_views (profile_user_id, viewer_user_id) VALUES (?, ?)", id, u);
    saveDb();
  }
  return { recorded: !reason, reason };
};
