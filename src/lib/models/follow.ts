import { run, saveDb, toggle } from "../db";

export const follow = (by: number, u: number, add: boolean) =>
  toggle("follows", "following_id", by, u, add, undefined, "follower_id");
export const requestFollow = (by: number, u: number, add: boolean) =>
  toggle("follow_requests", "target_id", by, u, add, undefined, "requester_id");
export const restrict = (kind: "block" | "mute", u: number, id: number, add: boolean) => {
  const changed = toggle(
    `user_${kind}s`,
    (kind === "block" ? "blocked" : "muted") + "_user_id",
    u,
    id,
    add,
  );
  if (changed && add && kind === "block") {
    for (const [t, a, b] of [
      ["follows", "follower_id", "following_id"],
      ["follow_requests", "requester_id", "target_id"],
    ])
      run(`DELETE FROM ${t} WHERE (${a} = ?1 AND ${b} = ?2) OR (${a} = ?2 AND ${b} = ?1)`, u, id);
    saveDb();
  }
  return changed;
};
