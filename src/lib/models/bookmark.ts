import { getDb, saveDb } from '../db';

export interface Bookmark {
  id: number;
  user_id: number;
  post_id: number;
  created_at: string;
}

export async function getBookmarksByUserId(userId: number): Promise<Bookmark[]> {
  const db = await getDb();
  const result = db.exec(
    'SELECT * FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC',
    [userId]
  );
  
  if (result.length === 0) return [];
  
  const columns = result[0].columns;
  return result[0].values.map(row => {
    const bookmark: any = {};
    columns.forEach((col, idx) => {
      bookmark[col] = row[idx];
    });
    return bookmark as Bookmark;
  });
}

export async function addBookmark(userId: number, postId: number): Promise<boolean> {
  const db = await getDb();
  
  try {
    db.run(
      'INSERT INTO bookmarks (user_id, post_id) VALUES (?, ?)',
      [userId, postId]
    );
    await saveDb();
    return true;
  } catch {
    return false;
  }
}

export async function removeBookmark(userId: number, postId: number): Promise<boolean> {
  const db = await getDb();
  
  db.run(
    'DELETE FROM bookmarks WHERE user_id = ? AND post_id = ?',
    [userId, postId]
  );
  await saveDb();
  return true;
}

export async function isBookmarked(userId: number, postId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    'SELECT id FROM bookmarks WHERE user_id = ? AND post_id = ?',
    [userId, postId]
  );
  return result.length > 0 && result[0].values.length > 0;
}
