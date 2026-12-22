import { getDb, saveDb } from "../db";

export async function addRetweet(
  userId: number,
  postId: number
): Promise<boolean> {
  const db = await getDb();

  const existing = db.exec(
    "SELECT id FROM retweets WHERE user_id = ? AND post_id = ?",
    [userId, postId]
  );

  if (existing.length > 0 && existing[0].values.length > 0) {
    return false;
  }

  db.run("INSERT INTO retweets (user_id, post_id) VALUES (?, ?)", [
    userId,
    postId,
  ]);

  db.run("UPDATE posts SET retweets_count = retweets_count + 1 WHERE id = ?", [
    postId,
  ]);

  await saveDb();
  return true;
}

export async function removeRetweet(
  userId: number,
  postId: number
): Promise<boolean> {
  const db = await getDb();

  const existing = db.exec(
    "SELECT id FROM retweets WHERE user_id = ? AND post_id = ?",
    [userId, postId]
  );

  if (existing.length === 0 || existing[0].values.length === 0) {
    return false;
  }

  db.run("DELETE FROM retweets WHERE user_id = ? AND post_id = ?", [
    userId,
    postId,
  ]);

  db.run(
    "UPDATE posts SET retweets_count = CASE WHEN retweets_count > 0 THEN retweets_count - 1 ELSE 0 END WHERE id = ?",
    [postId]
  );

  await saveDb();
  return true;
}

export async function hasUserRetweeted(
  userId: number,
  postId: number
): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    "SELECT id FROM retweets WHERE user_id = ? AND post_id = ?",
    [userId, postId]
  );
  return result.length > 0 && result[0].values.length > 0;
}
