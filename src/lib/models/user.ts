import { getDb, saveDb } from "../db";
import {
  encrypt,
  decrypt,
  hashEmail,
  isEncryptionConfigured,
} from "../crypto";
import { logAudit } from "../audit";

// 内部用（認証処理でのみ使用）- 機密情報を含む
export interface UserInternal {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  header_url: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  birth_date: string | null;
  email: string;
  email_hash: string | null;
  email_encrypted: string | null;
  password: string;
  email_verified: number;
  verification_token: string | null;
  created_at: string;
}

// 公開用 - 機密情報を含まない
export interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  header_url: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  birth_date: string | null;
  is_verified: number;
  created_at: string;
}

// 認証レスポンス用（メールは含むがパスワードは含まない）
export interface UserAuthResponse {
  id: number;
  username: string;
  display_name: string;
  email: string;
  email_verified: number;
}

// 公開可能なカラムのみ（パスワード、メール、トークンを除外）
const PUBLIC_COLUMNS =
  "id, username, display_name, avatar_url, header_url, bio, location, website, birth_date, is_verified, created_at";

// DBの行データをオブジェクトに変換するヘルパー
function rowToObject<T>(columns: string[], row: unknown[]): T {
  const obj: Record<string, unknown> = {};
  columns.forEach((col, idx) => {
    obj[col] = row[idx];
  });
  return obj as unknown as T;
}

// 暗号化されたメールを復号化（監査ログ付き）
async function decryptEmail(
  user: UserInternal,
  requesterId?: number
): Promise<string> {
  // 暗号化されたメールがある場合は復号化
  if (user.email_encrypted && isEncryptionConfigured()) {
    await logAudit("EMAIL_DECRYPTED", {
      userId: requesterId,
      targetUserId: user.id,
      details: `Email decrypted for user ${user.id}`,
    });
    return decrypt(user.email_encrypted);
  }
  // 暗号化されていない場合はそのまま返す（移行期間用）
  return user.email;
}

export async function getAllUsers(): Promise<User[]> {
  const db = await getDb();
  const result = db.exec(`SELECT ${PUBLIC_COLUMNS} FROM users ORDER BY created_at DESC`);
  
  if (result.length === 0) return [];
  
  const columns = result[0].columns;
  return result[0].values.map(row => rowToObject<User>(columns, row));
}

// 公開用 - 機密情報なし
export async function getUserById(id: number): Promise<User | undefined> {
  const db = await getDb();
  const result = db.exec(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`, [id]);
  
  if (result.length === 0 || result[0].values.length === 0) return undefined;
  
  return rowToObject<User>(result[0].columns, result[0].values[0]);
}

// 公開用 - 機密情報なし（大文字小文字を区別しない）
export async function getUserByUsername(username: string): Promise<User | undefined> {
  const db = await getDb();
  const result = db.exec(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE LOWER(username) = LOWER(?)`, [username]);
  
  if (result.length === 0 || result[0].values.length === 0) return undefined;
  
  return rowToObject<User>(result[0].columns, result[0].values[0]);
}

// 認証用 - 内部でのみ使用（パスワード検証に必要）
// ハッシュ化されたメールで検索し、暗号化されたメールを復号化
export async function getUserByEmailForAuth(
  email: string
): Promise<UserInternal | undefined> {
  const db = await getDb();

  // まずハッシュで検索（暗号化対応後）
  const emailHash = hashEmail(email);
  let result = db.exec("SELECT * FROM users WHERE email_hash = ?", [emailHash]);

  // ハッシュで見つからない場合は平文で検索（移行期間用）
  if (result.length === 0 || result[0].values.length === 0) {
    result = db.exec("SELECT * FROM users WHERE email = ?", [email]);
  }

  if (result.length === 0 || result[0].values.length === 0) return undefined;

  const user = rowToObject<UserInternal>(result[0].columns, result[0].values[0]);

  // 暗号化されたメールを復号化
  if (user.email_encrypted && isEncryptionConfigured()) {
    user.email = await decryptEmail(user);
  }

  return user;
}

// 認証用 - 内部でのみ使用（パスワード検証に必要、大文字小文字を区別しない）
export async function getUserByUsernameForAuth(
  username: string
): Promise<UserInternal | undefined> {
  const db = await getDb();
  const result = db.exec("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", [username]);

  if (result.length === 0 || result[0].values.length === 0) return undefined;

  const user = rowToObject<UserInternal>(result[0].columns, result[0].values[0]);

  // 暗号化されたメールを復号化
  if (user.email_encrypted && isEncryptionConfigured()) {
    user.email = await decryptEmail(user);
  }

  return user;
}

export async function createUser(
  username: string,
  displayName: string,
  email: string,
  password: string,
  avatarUrl?: string,
  bio?: string,
  verificationToken?: string,
  birthDate?: string
): Promise<UserAuthResponse> {
  const db = await getDb();

  // メールのハッシュ化と暗号化
  const emailHash = hashEmail(email);
  let emailEncrypted: string | null = null;
  let emailToStore = email; // 移行期間用に平文も保存

  if (isEncryptionConfigured()) {
    emailEncrypted = encrypt(email);
    // 暗号化が有効な場合、平文メールは空にする（セキュリティ強化）
    emailToStore = `encrypted_${emailHash.substring(0, 8)}`;
  }

  // メールハッシュまたはユーザー名で既存ユーザーをチェック（大文字小文字を区別しない）
  const existing = db.exec(
    "SELECT id FROM users WHERE email_hash = ? OR email = ? OR LOWER(username) = LOWER(?)",
    [emailHash, email, username]
  );
  if (existing.length > 0 && existing[0].values.length > 0) {
    throw new Error("このメールアドレスまたはユーザー名は既に使用されています");
  }

  // ユーザー名は小文字で正規化して保存
  const normalizedUsername = username.toLowerCase();

  db.run(
    `INSERT INTO users (username, display_name, email, email_hash, email_encrypted, password, avatar_url, bio, verification_token, birth_date) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      normalizedUsername,
      displayName,
      emailToStore,
      emailHash,
      emailEncrypted,
      password,
      avatarUrl || null,
      bio || null,
      verificationToken || null,
      birthDate || null,
    ]
  );

  await saveDb();

  // 監査ログ
  const userResult = db.exec("SELECT id FROM users WHERE username = ?", [normalizedUsername]);
  const userId = userResult[0]?.values[0]?.[0] as number;

  await logAudit("USER_SIGNUP", {
    userId,
    details: `New user registered: ${normalizedUsername}`,
  });

  // 公開情報のみ返す（パスワードは絶対に返さない）
  return {
    id: userId,
    username: normalizedUsername,
    display_name: displayName,
    email, // 元のメールアドレスを返す（暗号化前）
    email_verified: 0,
  };
}

export async function verifyUserEmail(token: string): Promise<boolean> {
  const db = await getDb();

  const result = db.exec(
    "SELECT id FROM users WHERE verification_token = ?",
    [token]
  );
  if (result.length === 0 || result[0].values.length === 0) {
    return false;
  }

  const userId = result[0].values[0][0] as number;
  db.run(
    "UPDATE users SET email_verified = 1, verification_token = NULL WHERE id = ?",
    [userId]
  );

  await saveDb();

  // 監査ログ
  await logAudit("USER_EMAIL_VERIFIED", {
    userId,
    details: `Email verified for user ${userId}`,
  });

  return true;
}

// 既存ユーザーのメールを暗号化（マイグレーション用）
export async function migrateUserEmails(): Promise<number> {
  const db = await getDb();

  if (!isEncryptionConfigured()) {
    console.warn("Encryption not configured - skipping migration");
    return 0;
  }

  // 暗号化されていないユーザーを取得
  const result = db.exec(
    "SELECT id, email FROM users WHERE email_encrypted IS NULL AND email NOT LIKE 'encrypted_%'"
  );

  if (result.length === 0 || result[0].values.length === 0) {
    return 0;
  }

  let migratedCount = 0;

  for (const row of result[0].values) {
    const userId = row[0] as number;
    const email = row[1] as string;

    const emailHash = hashEmail(email);
    const emailEncrypted = encrypt(email);
    const emailToStore = `encrypted_${emailHash.substring(0, 8)}`;

    db.run(
      "UPDATE users SET email = ?, email_hash = ?, email_encrypted = ? WHERE id = ?",
      [emailToStore, emailHash, emailEncrypted, userId]
    );

    migratedCount++;
  }

  await saveDb();

  await logAudit("ADMIN_ACTION", {
    details: `Migrated ${migratedCount} user emails to encrypted format`,
  });

  return migratedCount;
}
