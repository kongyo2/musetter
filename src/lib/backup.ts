import fs from 'fs';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DB_FILE = path.join(DATA_DIR, 'app.db');
const MAX_BACKUPS = 10; // 保持するバックアップの最大数

// バックアップディレクトリを作成
function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

// タイムスタンプ付きのバックアップファイル名を生成
function getBackupFileName(): string {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `app_${timestamp}.db`;
}

// 古いバックアップを削除（MAX_BACKUPSを超えた分）
function cleanOldBackups() {
  const files = fs.readdirSync(BACKUP_DIR)
    .filter(f => f.startsWith('app_') && f.endsWith('.db'))
    .map(f => ({
      name: f,
      path: path.join(BACKUP_DIR, f),
      time: fs.statSync(path.join(BACKUP_DIR, f)).mtime.getTime()
    }))
    .sort((a, b) => b.time - a.time); // 新しい順

  // MAX_BACKUPSを超えた古いファイルを削除
  if (files.length > MAX_BACKUPS) {
    const toDelete = files.slice(MAX_BACKUPS);
    for (const file of toDelete) {
      fs.unlinkSync(file.path);
      console.log(`[Backup] Deleted old backup: ${file.name}`);
    }
  }
}

// バックアップを作成
export function createBackup(): { success: boolean; fileName?: string; error?: string } {
  try {
    if (!fs.existsSync(DB_FILE)) {
      return { success: false, error: 'Database file not found' };
    }

    ensureBackupDir();
    
    const backupFileName = getBackupFileName();
    const backupPath = path.join(BACKUP_DIR, backupFileName);
    
    fs.copyFileSync(DB_FILE, backupPath);
    console.log(`[Backup] Created: ${backupFileName}`);
    
    cleanOldBackups();
    
    return { success: true, fileName: backupFileName };
  } catch (error) {
    console.error('[Backup] Error:', error);
    return { success: false, error: String(error) };
  }
}

// バックアップ一覧を取得
export function listBackups(): { name: string; date: Date; size: number }[] {
  try {
    ensureBackupDir();
    
    return fs.readdirSync(BACKUP_DIR)
      .filter(f => f.startsWith('app_') && f.endsWith('.db'))
      .map(f => {
        const filePath = path.join(BACKUP_DIR, f);
        const stats = fs.statSync(filePath);
        return {
          name: f,
          date: stats.mtime,
          size: stats.size
        };
      })
      .sort((a, b) => b.date.getTime() - a.date.getTime());
  } catch {
    return [];
  }
}

// バックアップから復元
export function restoreBackup(fileName: string): { success: boolean; error?: string } {
  try {
    const backupPath = path.join(BACKUP_DIR, fileName);
    
    if (!fs.existsSync(backupPath)) {
      return { success: false, error: 'Backup file not found' };
    }
    
    // 復元前に現在のDBをバックアップ
    if (fs.existsSync(DB_FILE)) {
      const preRestoreBackup = `pre_restore_${getBackupFileName()}`;
      fs.copyFileSync(DB_FILE, path.join(BACKUP_DIR, preRestoreBackup));
      console.log(`[Backup] Pre-restore backup: ${preRestoreBackup}`);
    }
    
    fs.copyFileSync(backupPath, DB_FILE);
    console.log(`[Backup] Restored from: ${fileName}`);
    
    return { success: true };
  } catch (error) {
    console.error('[Backup] Restore error:', error);
    return { success: false, error: String(error) };
  }
}

// 自動バックアップのインターバル（ミリ秒）
let backupInterval: NodeJS.Timeout | null = null;

// 自動バックアップを開始（デフォルト: 1時間ごと）
export function startAutoBackup(intervalMs: number = 60 * 60 * 1000) {
  if (backupInterval) {
    clearInterval(backupInterval);
  }
  
  // 起動時に即座にバックアップ
  createBackup();
  
  backupInterval = setInterval(() => {
    createBackup();
  }, intervalMs);
  
  console.log(`[Backup] Auto-backup started (interval: ${intervalMs / 1000 / 60} minutes)`);
}

// 自動バックアップを停止
export function stopAutoBackup() {
  if (backupInterval) {
    clearInterval(backupInterval);
    backupInterval = null;
    console.log('[Backup] Auto-backup stopped');
  }
}
