import { existsSync } from "fs";
import { unlink } from "fs/promises";
import path from "path";

import type { Database } from "sql.js";

const URL_PREFIXES = ["/api/uploads/", "/uploads/"];

export interface ResolvedUploadPath {
  absolutePath: string;
  rel: string;
  root: "data" | "public";
  ledger: boolean;
}

function normalizeUploadRel(imageUrl: string | null | undefined): string | null {
  if (!imageUrl || typeof imageUrl !== "string") return null;
  let urlPath = imageUrl.trim();
  if (/^https?:\/\//i.test(urlPath)) {
    try {
      urlPath = new URL(urlPath).pathname;
    } catch {
      return null;
    }
  }
  urlPath = urlPath.split(/[?#]/)[0];
  let relative: string | null = null;
  for (const prefix of URL_PREFIXES) {
    if (urlPath.startsWith(prefix)) {
      relative = urlPath.slice(prefix.length);
      break;
    }
  }
  if (!relative) return null;
  try {
    relative = decodeURIComponent(relative);
  } catch {}
  if (!relative || relative.includes("\\") || relative.includes("\0")) return null;
  const rel = relative
    .split("/")
    .filter((s) => s && s !== ".")
    .join("/");
  if (!rel || rel.split("/").some((s) => s === "..")) return null;
  return rel;
}

export function resolveUploadPaths(imageUrl: string | null | undefined): ResolvedUploadPath[] {
  const rel = normalizeUploadRel(imageUrl);
  if (!rel) return [];
  const roots: Array<{ root: string; kind: "data" | "public" }> = [
    { root: path.resolve(process.cwd(), "data", "uploads"), kind: "data" },
    { root: path.resolve(process.cwd(), "public", "uploads"), kind: "public" },
  ];
  const resolved: ResolvedUploadPath[] = [];
  for (const candidate of roots) {
    const target = path.resolve(candidate.root, rel);
    if (target !== candidate.root && !target.startsWith(candidate.root + path.sep)) return [];
    resolved.push({
      absolutePath: target,
      rel,
      root: candidate.kind,
      ledger: candidate.kind === "data",
    });
  }
  return resolved;
}

function urlVariants(imageUrl: string): string[] {
  const bare = normalizeUploadRel(imageUrl);
  if (!bare) return [imageUrl];
  const encoded = bare.split("/").map(encodeURIComponent).join("/");
  return Array.from(
    new Set([
      imageUrl,
      "/api/uploads/" + bare,
      "/uploads/" + bare,
      "/api/uploads/" + encoded,
      "/uploads/" + encoded,
    ]),
  );
}

const REFERENCE_COLUMNS: Array<[string, string]> = [
  ["posts", "image_url"],
  ["comments", "image_url"],
  ["comment_replies", "image_url"],
  ["drafts", "image_url"],
  ["users", "avatar_url"],
  ["users", "header_url"],
  ["messages", "image_url"],
  ["conversations", "group_avatar_url"],
  ["lists", "cover_image_url"],
  ["ads", "image_url"],
];

export function isUploadReferenced(db: Database, imageUrl: string): boolean {
  for (const [table, column] of REFERENCE_COLUMNS) {
    for (const variant of urlVariants(imageUrl)) {
      const escaped = variant.replace(/[\\%_]/g, (c) => "\\" + c);
      try {
        const result = db.exec(
          "SELECT 1 FROM " +
            table +
            " WHERE " +
            column +
            " = ?" +
            " OR " +
            column +
            " LIKE ? ESCAPE '\\'" +
            " OR " +
            column +
            " LIKE ? ESCAPE '\\'" +
            " OR " +
            column +
            " LIKE ? ESCAPE '\\'" +
            " OR " +
            column +
            " LIKE ? ESCAPE '\\'" +
            " OR " +
            column +
            " LIKE ? ESCAPE '\\' LIMIT 1",
          [
            variant,
            escaped + ",%",
            "%," + escaped,
            "%," + escaped + ",%",
            "%" + escaped,
            "%" + escaped + "?%",
          ],
        );
        if (result.length > 0 && result[0].values.length > 0) return true;
      } catch {}
    }
  }
  return false;
}

export async function deleteUploadIfUnused(
  db: Database,
  imageUrl: string | null | undefined,
): Promise<boolean> {
  if (!imageUrl || typeof imageUrl !== "string") return false;
  const all = resolveUploadPaths(imageUrl);
  if (all.length === 0) return false;
  if (isUploadReferenced(db, imageUrl)) return false;
  let removed = false;
  let dataGone = false;
  for (const resolved of all) {
    const existed = existsSync(resolved.absolutePath);
    try {
      await unlink(resolved.absolutePath);
      removed = true;
      if (resolved.ledger) dataGone = true;
    } catch {
      if (resolved.ledger && !existed) dataGone = true;
    }
  }
  try {
    if (dataGone) {
      db.run("DELETE FROM upload_files WHERE path = ?", [all[0].rel]);
      const { saveDb } = await import("@/lib/db");
      await saveDb();
    }
  } catch {}
  return removed;
}

export function collectUserUploadUrls(db: Database, userId: number): string[] {
  const urls = new Set<string>();
  const selects: Array<[string, unknown[]]> = [
    ["SELECT image_url FROM posts WHERE user_id = ?", [userId]],
    [
      "SELECT image_url FROM comments WHERE user_id = ? OR post_id IN (SELECT id FROM posts WHERE user_id = ?)",
      [userId, userId],
    ],
    [
      "SELECT image_url FROM comment_replies WHERE user_id = ? OR comment_id IN (SELECT id FROM comments WHERE user_id = ? OR post_id IN (SELECT id FROM posts WHERE user_id = ?))",
      [userId, userId, userId],
    ],
    ["SELECT image_url FROM drafts WHERE user_id = ?", [userId]],
    ["SELECT image_url FROM messages WHERE sender_id = ?", [userId]],
    ["SELECT avatar_url FROM users WHERE id = ?", [userId]],
    ["SELECT header_url FROM users WHERE id = ?", [userId]],
    ["SELECT cover_image_url FROM lists WHERE user_id = ?", [userId]],
    ["SELECT image_url FROM ads WHERE user_id = ?", [userId]],
    [
      "SELECT group_avatar_url FROM conversations WHERE id IN (SELECT conversation_id FROM conversation_participants WHERE user_id = ?)",
      [userId],
    ],
  ];
  for (const [sql, params] of selects) {
    try {
      const rows = db.exec(sql, params as never[]);
      if (rows.length === 0) continue;
      for (const v of rows[0].values) {
        const url = v[0];
        if (typeof url !== "string" || !url) continue;
        for (const part of url.split(",")) {
          const trimmed = part.trim();
          if (trimmed) urls.add(trimmed);
        }
      }
    } catch {}
  }
  try {
    const rows = db.exec("SELECT path FROM upload_files WHERE user_id = ?", [userId]);
    if (rows.length > 0) {
      for (const v of rows[0].values) {
        const rel = String(v[0] ?? "");
        if (rel) urls.add("/api/uploads/" + rel);
      }
    }
  } catch {}
  return [...urls];
}

export async function purgeUserUploads(
  db: Database,
  userId: number,
  urls: string[] = [],
): Promise<number> {
  let removed = 0;
  for (const url of new Set(urls)) {
    try {
      if (await deleteUploadIfUnused(db, url)) removed += 1;
    } catch {}
  }
  try {
    db.run("DELETE FROM upload_files WHERE user_id = ?", [userId]);
    const { saveDb } = await import("@/lib/db");
    await saveDb();
  } catch {}
  return removed;
}
