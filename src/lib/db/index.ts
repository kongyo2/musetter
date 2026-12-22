import fs from "fs";
import path from "path";

import initSqlJs, { Database as SqlJsDatabase, SqlJsStatic } from "sql.js";

import { createBackup, getPendingRestoreFileName, clearPendingRestore } from "../backup";
import { hashOpaqueToken } from "../tokenHash";
import {
  createUsersTable,
  createSessionsTable,
  createPostsTable,
  createEngagementTables,
  createPushSubscriptionsTable,
} from "./schema";
import { createAiTables } from "./schema-ai";
import {
  createEconomyTables,
  createAdTables,
  createShopTables,
  createHandleMarketTables,
} from "./schema-economy";
import {
  createPollTables,
  createAuditTables,
  createListTables,
  createMessageTables,
  createSocialTables,
  createMiscTables,
  createProfileViewsTable,
  createIndexes,
} from "./schema-extended";

const dbPath = path.join(process.cwd(), "data", "app.db");

const globalForDb = globalThis as unknown as {
  db: SqlJsDatabase | null;
  SQL: SqlJsStatic | null;
};

let db: SqlJsDatabase | null = globalForDb.db || null;
let SQL: SqlJsStatic | null = globalForDb.SQL || null;

export async function getDb(): Promise<SqlJsDatabase> {
  if (db) return db;

  if (!SQL) {
    const wasmBinary = fs.readFileSync(
      path.join(process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm"),
    );
    SQL = await initSqlJs({ wasmBinary: wasmBinary.buffer as ArrayBuffer });
  }

  const dataDir = path.dirname(dbPath);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  let currentDb: SqlJsDatabase;
  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    currentDb = new SQL.Database(buffer);
    const pendingRestore = getPendingRestoreFileName();
    if (pendingRestore) {
      const restorePath = path.join(process.cwd(), "data", "backups", pendingRestore);
      if (fs.existsSync(restorePath)) {
        const restoreBuffer = fs.readFileSync(restorePath);
        currentDb = new SQL.Database(restoreBuffer);
        console.log("[Backup] Applied scheduled restore: " + pendingRestore);
      } else {
        console.error("[Backup] Scheduled restore file missing: " + pendingRestore);
      }
      clearPendingRestore();
    }
  } else {
    currentDb = new SQL.Database();
  }

  const migrated = initializeDatabase(currentDb);
  db = currentDb;
  globalForDb.db = db;
  globalForDb.SQL = SQL;

  if (!fs.existsSync(dbPath) || migrated) {
    saveDatabase(currentDb);
  }

  return db;
}

function saveDatabase(database: SqlJsDatabase) {
  const data = database.export();
  const buffer = Buffer.from(data);
  const tmpPath = `${dbPath}.tmp-${process.pid}`;
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, "w");
    fs.writeSync(fd, buffer, 0, buffer.length, 0);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, dbPath);
  } catch (error) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    throw error;
  }
}

function initializeDatabase(database: SqlJsDatabase): boolean {
  createUsersTable(database);
  let migrated = createSessionsTable(database);
  createPostsTable(database);
  createEngagementTables(database);
  createPushSubscriptionsTable(database);
  createPollTables(database);
  createAuditTables(database);
  createListTables(database);
  createMessageTables(database);
  const participantColumns = database.exec("PRAGMA table_info(conversation_participants)");
  const hasLastReadColumn =
    participantColumns.length > 0 &&
    participantColumns[0].values.some((row) => String(row[1]) === "last_read_message_id");
  if (!hasLastReadColumn) {
    database.run(
      "ALTER TABLE conversation_participants ADD COLUMN last_read_message_id INTEGER DEFAULT 0",
    );
    database.run(
      "UPDATE conversation_participants SET last_read_message_id = COALESCE((SELECT MAX(m.id) FROM messages m WHERE m.conversation_id = conversation_participants.conversation_id AND m.is_read = 1 AND m.sender_id != conversation_participants.user_id), 0)",
    );
    migrated = true;
  }
  createSocialTables(database);
  createMiscTables(database);
  createEconomyTables(database);
  createAdTables(database);
  createShopTables(database);
  createHandleMarketTables(database);
  createProfileViewsTable(database);
  createAiTables(database);
  const setlogTables = database.exec(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('setlog_entries','setlog_invites','setlog_members','setlog_rooms')",
  );
  if (setlogTables.length && setlogTables[0].values.length) {
    for (const row of setlogTables[0].values) {
      database.run(`DROP TABLE IF EXISTS "${String(row[0])}"`);
    }
    migrated = true;
  }
  database.run(
    "CREATE TABLE IF NOT EXISTS upload_files (" +
      "path TEXT PRIMARY KEY, " +
      "user_id INTEGER NOT NULL, " +
      "bytes INTEGER NOT NULL, " +
      "created_at TEXT DEFAULT CURRENT_TIMESTAMP)",
  );
  createIndexes(database);

  const legacyTokenRows = database.exec(
    "SELECT id, reset_token FROM users WHERE reset_token IS NOT NULL AND reset_token NOT LIKE 'sha256:%'",
  );
  if (legacyTokenRows.length > 0) {
    for (const row of legacyTokenRows[0].values) {
      database.run("UPDATE users SET reset_token = ? WHERE id = ?", [
        hashOpaqueToken(String(row[1])),
        row[0],
      ]);
      migrated = true;
    }
  }

  const legacyVerifyRows = database.exec(
    "SELECT id, verification_token FROM users WHERE verification_token IS NOT NULL AND verification_token NOT LIKE 'sha256:%'",
  );
  if (legacyVerifyRows.length > 0) {
    for (const row of legacyVerifyRows[0].values) {
      database.run(
        "UPDATE users SET verification_token = ?, verification_token_expiry = datetime('now', '+24 hours') WHERE id = ?",
        [hashOpaqueToken(String(row[1])), row[0]],
      );
      migrated = true;
    }
  }

  return migrated;
}

let lastBackupTime = 0;
const BACKUP_INTERVAL = 30 * 60 * 1000;

let lastSaveAt = 0;
let scheduledSaveTimer: ReturnType<typeof setTimeout> | null = null;
let scheduledSaveWaiters: Array<() => void> = [];
const SAVE_THROTTLE_MS = 5000;

export async function saveDb() {
  if (db) {
    saveDatabase(db);
    const now = Date.now();
    lastSaveAt = now;
    if (now - lastBackupTime > BACKUP_INTERVAL) {
      createBackup();
      lastBackupTime = now;
    }
  }
}

export function saveDbSoon(): Promise<void> {
  if (!db) return Promise.resolve();
  return new Promise((resolve) => {
    scheduledSaveWaiters.push(resolve);
    if (scheduledSaveTimer) return;
    const delay = Math.max(0, lastSaveAt + SAVE_THROTTLE_MS - Date.now());
    scheduledSaveTimer = setTimeout(async () => {
      scheduledSaveTimer = null;
      const waiters = scheduledSaveWaiters;
      scheduledSaveWaiters = [];
      try {
        await saveDb();
      } catch (error) {
        console.error("Deferred saveDb failed:", error);
      } finally {
        for (const waiter of waiters) waiter();
      }
    }, delay);
  });
}
