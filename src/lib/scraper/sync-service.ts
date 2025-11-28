// Twitter Mirror Sync Service
// リアルタイム性を重視した同期サービス

import { searchUserTweets } from './yahoo-realtime';
import {
  createMirrorAccountsTable,
  getOrCreateMirrorAccount,
  mirrorTweet,
  getAllMirrorAccounts,
  getHandleList,
  isTweetMirrored,
} from './mirror-accounts';
import { TweetData } from './types';

// 同期状態
interface SyncState {
  isRunning: boolean;
  lastSyncTime: Date | null;
  syncCount: number;
  errorCount: number;
  currentHandle: string | null;
}

const syncState: SyncState = {
  isRunning: false,
  lastSyncTime: null,
  syncCount: 0,
  errorCount: 0,
  currentHandle: null,
};

// 同期間隔（ミリ秒）- 5分ごと（リアルタイム性重視）
const SYNC_INTERVAL = 5 * 60 * 1000;

// 1ユーザーあたりの最大ページ数
const MAX_PAGES_PER_USER = 3;

// 並列処理数
const MAX_CONCURRENT = 10;

// 初期化
let initialized = false;

export async function initializeSyncService(): Promise<void> {
  if (initialized) return;
  
  await createMirrorAccountsTable();
  initialized = true;
  console.log('[Mirror Sync] Service initialized');
}

// 単一ユーザーの同期
export async function syncUser(handle: string): Promise<{ success: boolean; count: number; error?: string }> {
  try {
    console.log(`[Mirror Sync] Syncing @${handle}...`);

    // ミラーアカウントが無効化されていないかチェック
    const { getDb } = await import('@/lib/db');
    const db = await getDb();
    const accountCheck = db.exec(
      'SELECT is_active FROM mirror_accounts WHERE twitter_handle = ?',
      [handle.toLowerCase().replace('@', '')]
    );
    if (accountCheck.length > 0 && accountCheck[0].values.length > 0) {
      const isActive = accountCheck[0].values[0][0];
      if (isActive === 0) {
        console.log(`[Mirror Sync] @${handle} is disabled, skipping...`);
        return { success: true, count: 0, error: 'Account disabled' };
      }
    }

    // 過去24時間のツイートを取得
    // 転載済みチェッカーを渡して、転載済みツイートが見つかったら早期終了
    const sinceDate = new Date();
    sinceDate.setHours(sinceDate.getHours() - 24);

    const tweets = await searchUserTweets(
      handle,
      sinceDate,
      MAX_PAGES_PER_USER,
      isTweetMirrored // 転載済みチェッカーを渡す
    );

    if (tweets.length === 0) {
      return { success: true, count: 0 };
    }

    // 最初のツイートからユーザー情報を取得
    const firstTweet = tweets[0];

    // ミラーアカウントを取得または作成
    const mirrorAccount = await getOrCreateMirrorAccount(
      handle,
      firstTweet.name,
      firstTweet.profileImage,
      firstTweet.userId
    );

    // ツイートを古い順にソート（古いものから転載することで時系列が正しくなる）
    tweets.sort((a, b) => {
      if (!a.createdDateTime || !b.createdDateTime) return 0;
      return a.createdDateTime.getTime() - b.createdDateTime.getTime();
    });

    // ツイートを転載（searchUserTweetsで既に転載済みは除外されている）
    let mirroredCount = 0;
    for (const tweet of tweets) {
      const postId = await mirrorTweet(mirrorAccount, tweet);
      if (postId) {
        mirroredCount++;
      }
    }

    console.log(`[Mirror Sync] @${handle}: ${mirroredCount}/${tweets.length} tweets mirrored`);
    return { success: true, count: mirroredCount };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Mirror Sync] Error syncing @${handle}:`, errorMessage);
    return { success: false, count: 0, error: errorMessage };
  }
}

// バッチ同期（並列処理）
export async function syncBatch(handles: string[]): Promise<{ total: number; success: number; failed: number }> {
  const results = { total: handles.length, success: 0, failed: 0 };
  
  // 並列処理でバッチ実行
  const batches: string[][] = [];
  for (let i = 0; i < handles.length; i += MAX_CONCURRENT) {
    batches.push(handles.slice(i, i + MAX_CONCURRENT));
  }
  
  for (const batch of batches) {
    const promises = batch.map(handle => syncUser(handle));
    const batchResults = await Promise.all(promises);
    
    for (const result of batchResults) {
      if (result.success) {
        results.success++;
      } else {
        results.failed++;
      }
    }
    
    // バッチ間で少し待機（レート制限対策）
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  return results;
}

// 全ユーザー同期
export async function syncAllUsers(): Promise<void> {
  if (syncState.isRunning) {
    console.log('[Mirror Sync] Sync already in progress, skipping...');
    return;
  }
  
  syncState.isRunning = true;
  syncState.syncCount++;
  
  try {
    console.log('[Mirror Sync] Starting full sync...');
    
    const handles = await getHandleList();
    console.log(`[Mirror Sync] Found ${handles.length} handles to sync`);
    
    const results = await syncBatch(handles);
    
    syncState.lastSyncTime = new Date();
    console.log(`[Mirror Sync] Full sync completed: ${results.success}/${results.total} successful`);
    
  } catch (error) {
    syncState.errorCount++;
    console.error('[Mirror Sync] Full sync failed:', error);
  } finally {
    syncState.isRunning = false;
    syncState.currentHandle = null;
  }
}

// 同期状態を取得
export function getSyncState(): SyncState {
  return { ...syncState };
}

// 定期同期を開始
let syncInterval: NodeJS.Timeout | null = null;

export function startPeriodicSync(): void {
  if (syncInterval) {
    console.log('[Mirror Sync] Periodic sync already running');
    return;
  }
  
  console.log(`[Mirror Sync] Starting periodic sync (interval: ${SYNC_INTERVAL / 1000}s)`);
  
  // 初回実行
  syncAllUsers();
  
  // 定期実行
  syncInterval = setInterval(() => {
    syncAllUsers();
  }, SYNC_INTERVAL);
}

export function stopPeriodicSync(): void {
  if (syncInterval) {
    clearInterval(syncInterval);
    syncInterval = null;
    console.log('[Mirror Sync] Periodic sync stopped');
  }
}

// 手動同期トリガー
export async function triggerManualSync(handles?: string[]): Promise<{ total: number; success: number; failed: number }> {
  await initializeSyncService();
  
  const targetHandles = handles || await getHandleList();
  return syncBatch(targetHandles);
}
