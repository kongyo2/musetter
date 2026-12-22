import { need, status, toggles, uid } from "@/lib/ai";
import { restrict } from "@/lib/models/follow";

export const restrictions = (kind: "block" | "mute", field: string) => ({
  GET: status(`user_${kind}s WHERE user_id = ? AND ${field}_user_id`, "user_id", field, uid),
  ...toggles((u, user_id, active) => {
    need(user_id !== u, "自分自身は対象にできません");
    return { user_id, active, changed: restrict(kind, u, user_id, active) };
  }, uid),
});
