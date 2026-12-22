import { ai, marks, need, one, read, run, saveDb } from "@/lib/ai";

const KEYS = [
  "likes",
  "retweets",
  "replies",
  "follows",
  "mentions",
  "comment_likes",
  "comment_retweets",
  "tips",
  "quotes",
  "gifts",
  "handle_sales",
  "transfers",
  "dms",
  "bet_results",
  "poll_ended",
];
const get = (u: number) => one(`SELECT ${KEYS} FROM notification_settings WHERE user_id = ?`, u);
const settings = (v: (k: string) => unknown) => ({
  settings: Object.fromEntries(KEYS.map((k) => [k, v(k) === 1])),
});

export const GET = read(60, (u) => {
  const s = get(u);
  return settings((k) => s?.[k] ?? 1);
});

export const PUT = ai("write", 30, (u, b) => {
  const s = get(u),
    value = (k: string) => (typeof b[k] === "boolean" ? +b[k] : (s?.[k] ?? 1));
  need(
    KEYS.some((k) => typeof b[k] === "boolean"),
    `${KEYS.join("|")} のいずれかを boolean で指定してください`,
  );
  run(
    `INSERT INTO notification_settings (user_id, ${KEYS}) VALUES (?, ${marks(KEYS)}) ON CONFLICT(user_id) DO UPDATE SET ${KEYS.map((k) => `${k} = excluded.${k}`)}, updated_at = CURRENT_TIMESTAMP`,
    u,
    ...KEYS.map(value),
  );
  saveDb();
  return settings(value);
});
