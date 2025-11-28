// Twitter Mirror Scraper - メインエクスポート

export * from './types';
export * from './yahoo-realtime';
export * from './mirror-accounts';
export * from './sync-service';

// 便利な初期化関数
import { initializeSyncService, startPeriodicSync, stopPeriodicSync } from './sync-service';

export async function initializeTwitterMirror(): Promise<void> {
  await initializeSyncService();
  console.log('[Twitter Mirror] Initialized');
}

export function startTwitterMirror(): void {
  startPeriodicSync();
  console.log('[Twitter Mirror] Started');
}

export function stopTwitterMirror(): void {
  stopPeriodicSync();
  console.log('[Twitter Mirror] Stopped');
}
