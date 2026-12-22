import crypto from "crypto";

const LOGIN_KEY_PREFIX = "SK1-";

const LOGIN_KEY_RE = /SK1-[0-9A-F]{16,80}/i;

export function generateLoginKey(): string {
  return LOGIN_KEY_PREFIX + crypto.randomBytes(20).toString("hex").toUpperCase();
}

export function normalizeLoginKey(input: string): string | null {
  if (typeof input !== "string") return null;
  const match = input.match(LOGIN_KEY_RE);
  if (!match) return null;
  return match[0].toUpperCase();
}

export function hashLoginKey(key: string): string {
  const normalized = normalizeLoginKey(key) ?? key.trim().toUpperCase();
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

export interface LegacyCredentials {
  accountNumber: string | null;
  passphrase: string | null;
}

const LEGACY_ACCOUNT_RE = /アカウント番号\s*[:：]\s*([A-Za-z0-9@._-]{3,40})/;
const LEGACY_PASSPHRASE_RE = /パスフレーズ\s*[:：]\s*(\S+)/;

export function extractLegacyCredentials(text: string): LegacyCredentials {
  if (typeof text !== "string") return { accountNumber: null, passphrase: null };
  const acct = text.match(LEGACY_ACCOUNT_RE);
  const pass = text.match(LEGACY_PASSPHRASE_RE);
  return {
    accountNumber: acct ? acct[1].trim() : null,
    passphrase: pass ? pass[1].trim() : null,
  };
}

export function buildLoginKeyFile(params: {
  accountNumber: string;
  username: string;
  key: string;
  createdAt?: Date;
}): string {
  const createdAt = params.createdAt ?? new Date();
  return [
    "Musetter ログインキー",
    "=====================",
    "",
    "このファイルをログイン画面にアップロードすると、パスフレーズを入力せずにログインできます。",
    "このファイルはパスフレーズと同じ扱いです。他人に渡したり、公開の場所に置いたりしないでください。",
    "",
    "アカウント番号: " + params.accountNumber,
    "ユーザー名: @" + params.username,
    "ログインキー: " + params.key,
    "",
    "発行日時: " + createdAt.toISOString(),
    "",
    "キーを作り直すには、パスフレーズでログインして 設定 → セキュリティ → ログインキー から再発行してください。",
    "",
  ].join("\n");
}

export function loginKeyFileName(username: string): string {
  return "musetter-login-key-" + username + ".txt";
}
