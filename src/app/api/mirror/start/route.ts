// Twitter Mirror Auto-Sync Start API
// 自動同期の開始/停止

import { NextRequest, NextResponse } from 'next/server';
import { 
  initializeSyncService,
  startPeriodicSync,
  stopPeriodicSync,
  getSyncState 
} from '@/lib/scraper/sync-service';

// POST: 自動同期を開始
export async function POST() {
  try {
    await initializeSyncService();
    startPeriodicSync();
    
    return NextResponse.json({
      success: true,
      message: 'Periodic sync started',
      state: getSyncState(),
    });
  } catch (error) {
    console.error('[Mirror Start API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to start sync' },
      { status: 500 }
    );
  }
}

// DELETE: 自動同期を停止
export async function DELETE() {
  try {
    stopPeriodicSync();
    
    return NextResponse.json({
      success: true,
      message: 'Periodic sync stopped',
      state: getSyncState(),
    });
  } catch (error) {
    console.error('[Mirror Start API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to stop sync' },
      { status: 500 }
    );
  }
}
