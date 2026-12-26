import { page, read, userColumns, users } from "@/lib/ai";

export const GET = read(120, (u, q) => {
  const list = (kind: string, join: string, me: string, prefix: string) =>
    users(
      `SELECT ${userColumns()} FROM user_${kind}s b JOIN users u ON u.id = b.${join} WHERE b.${me} = ? ORDER BY b.created_at DESC, b.id DESC LIMIT ? OFFSET ?`,
      u,
      ...page(q, 1000, 1000, prefix, ""),
    );
  return {
    blocked: list("block", "blocked_user_id", "user_id", "blocked_"),
    muted: list("mute", "muted_user_id", "user_id", "muted_"),
    blocked_by: list("block", "user_id", "blocked_user_id", "blocked_by_"),
  };
});
