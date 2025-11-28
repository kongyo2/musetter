// Auto Sync Module
// サーバー起動時に自動的にMirror同期を開始

import { initializeSyncService, startPeriodicSync, getSyncState } from './sync-service';

let initialized = false;

export async function startMirrorSync() {
  if (initialized) {
    console.log('[Auto Sync] Already initialized, skipping...');
    return;
  }

  try {
    console.log('[Auto Sync] Initializing Mirror sync service...');
    
    // 少し待ってからDBが準備できるのを待つ
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    await initializeSyncService();
    startPeriodicSync();
    
    initialized = true;
    console.log('[Auto Sync] Mirror sync service started successfully');
    console.log('[Auto Sync] Sync interval: 5 minutes');
    
    // 状態をログ出力
    const state = getSyncState();
    console.log('[Auto Sync] Initial state:', state);
  } catch (error) {
    console.error('[Auto Sync] Failed to start Mirror sync:', error);
  }
}

export function isSyncInitialized() {
  return initialized;
}
