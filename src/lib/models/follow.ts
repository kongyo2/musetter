import { getDb, saveDb } from "../db";

export interface FollowStats {
  followingCount: number;
  followersCount: number;
}

export async function followUser(followerId: number, followingId: number): Promise<boolean> {
  if (followerId === followingId) {
    throw new Error("自分自身をフォローすることはできません");
  }

  const db = await getDb();
  
  try {
    db.run(
      "INSERT INTO follows (follower_id, following_id) VALUES (?, ?)",
      [followerId, followingId]
    );
    await saveDb();
    
    return true;
  } catch {
    return false;
  }
}

export async function unfollowUser(followerId: number, followingId: number): Promise<boolean> {
  const db = await getDb();
  
  const removed = db.exec(
    "DELETE FROM follows WHERE follower_id = ? AND following_id = ? RETURNING follower_id",
    [followerId, followingId]
  );
  if (removed.length > 0 && removed[0].values.length > 0) {
    await saveDb();
    return true;
  }
  return false;
}

export async function isFollowing(followerId: number, followingId: number): Promise<boolean> {
  const db = await getDb();
  
  const result = db.exec(
    "SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?",
    [followerId, followingId]
  );
  
  return result.length > 0 && result[0].values.length > 0;
}

export async function getFollowStats(userId: number): Promise<FollowStats> {
  const db = await getDb();
  
  const followingResult = db.exec(
    "SELECT COUNT(*) FROM follows WHERE follower_id = ?",
    [userId]
  );
  
  const followersResult = db.exec(
    "SELECT COUNT(*) FROM follows WHERE following_id = ?",
    [userId]
  );
  
  return {
    followingCount: followingResult[0]?.values[0]?.[0] as number || 0,
    followersCount: followersResult[0]?.values[0]?.[0] as number || 0,
  };
}

export async function sendFollowRequest(requesterId: number, targetId: number): Promise<boolean> {
  if (requesterId === targetId) {
    throw new Error("自分自身にリクエストを送ることはできません");
  }

  const db = await getDb();
  
  try {
    db.run(
      "INSERT INTO follow_requests (requester_id, target_id, status) VALUES (?, ?, 'pending')",
      [requesterId, targetId]
    );
    await saveDb();
    return true;
  } catch {
    return false;
  }
}

export async function approveFollowRequest(requesterId: number, targetId: number): Promise<boolean> {
  const db = await getDb();

  const removed = db.exec(
    "DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending' RETURNING requester_id",
    [requesterId, targetId]
  );
  if (removed.length === 0 || removed[0].values.length === 0) {
    return false;
  }

  try {
    db.run(
      "INSERT INTO follows (follower_id, following_id) VALUES (?, ?)",
      [requesterId, targetId]
    );
    await saveDb();
    return true;
  } catch {
    await saveDb();
    return false;
  }
}

export async function rejectFollowRequest(requesterId: number, targetId: number): Promise<boolean> {
  const db = await getDb();
  
  const removed = db.exec(
    "DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ? RETURNING requester_id",
    [requesterId, targetId]
  );
  if (removed.length > 0 && removed[0].values.length > 0) {
    await saveDb();
    return true;
  }
  return false;
}

export async function getPendingFollowRequests(userId: number): Promise<{ id: number; requester_id: number; created_at: string }[]> {
  const db = await getDb();
  
  const result = db.exec(
    "SELECT id, requester_id, created_at FROM follow_requests WHERE target_id = ? AND status = 'pending' ORDER BY created_at DESC",
    [userId]
  );
  
  if (result.length === 0) return [];
  
  return result[0].values.map(row => ({
    id: row[0] as number,
    requester_id: row[1] as number,
    created_at: row[2] as string,
  }));
}

export async function isUserPrivate(userId: number): Promise<boolean> {
  const db = await getDb();
  
  const result = db.exec(
    "SELECT is_private FROM users WHERE id = ?",
    [userId]
  );
  
  if (result.length === 0 || result[0].values.length === 0) return false;
  return result[0].values[0][0] === 1;
}
