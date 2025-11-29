import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';
import path from 'path';
import fs from 'fs';
import { createBackup } from '../backup';
import { createUsersTable, createSessionsTable, createPostsTable, createEngagementTables } from './schema';
import { createPollTables, createAuditTables, createListTables, createMessageTables, createSocialTables, createMiscTables, createProfileViewsTable, createIndexes } from './schema-extended';
import { createEconomyTables, createAdTables, createShopTables, createHandleMarketTables } from './schema-economy';
import { createMirrorTables } from './schema-mirror';

const dbPath = path.join(process.cwd(), 'data', 'app.db');

const globalForDb = globalThis as unknown as {
  db: SqlJsDatabase | null;
  SQL: any;
};

let db: SqlJsDatabase | null = globalForDb.db || null;
let SQL: any = globalForDb.SQL || null;

export async function getDb(): Promise<SqlJsDatabase> {
  if (db) return db;

  if (!SQL) {
    const wasmBinary = fs.readFileSync(
      path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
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
  } else {
    currentDb = new SQL.Database();
  }

  initializeDatabase(currentDb);
  db = currentDb;
  globalForDb.db = db;
  globalForDb.SQL = SQL;

  if (!fs.existsSync(dbPath)) {
    saveDatabase(currentDb);
  }

  return db;
}

function saveDatabase(database: SqlJsDatabase) {
  const data = database.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);
}

function initializeDatabase(database: SqlJsDatabase) {
  createUsersTable(database);
  createSessionsTable(database);
  createPostsTable(database);
  createEngagementTables(database);
  createPollTables(database);
  createAuditTables(database);
  createListTables(database);
  createMessageTables(database);
  createSocialTables(database);
  createMiscTables(database);
  createEconomyTables(database);
  createAdTables(database);
  createShopTables(database);
  createHandleMarketTables(database);
  createMirrorTables(database);
  createProfileViewsTable(database);
  createIndexes(database);
}

export function closeDb() {
  if (db) {
    saveDatabase(db);
    db.close();
    db = null;
  }
}

let lastBackupTime = 0;
const BACKUP_INTERVAL = 30 * 60 * 1000;

export async function saveDb() {
  if (db) {
    saveDatabase(db);
    const now = Date.now();
    if (now - lastBackupTime > BACKUP_INTERVAL) {
      createBackup();
      lastBackupTime = now;
    }
  }
}

export function resetDbCache() {
  if (db) {
    db.close();
    db = null;
    globalForDb.db = null;
  }
}
