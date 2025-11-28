// Twitter Mirror Sync API
// 手動同期トリガー用エンドポイント

import { NextRequest, NextResponse } from 'next/server';
import { 
  initializeSyncService, 
  triggerManualSync, 
  getSyncState,
  syncUser 
} from '@/lib/scraper/sync-service';

// GET: 同期状態を取得
export async function GET() {
  try {
    const state = getSyncState();
    return NextResponse.json({
      success: true,
      state,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: 'Failed to get sync state' },
      { status: 500 }
    );
  }
}

// POST: 手動同期をトリガー
export async function POST(request: NextRequest) {
  try {
    await initializeSyncService();
    
    const body = await request.json().catch(() => ({}));
    const { handles, handle } = body;
    
    // 単一ユーザー同期
    if (handle) {
      const result = await syncUser(handle);
      return NextResponse.json({
        success: result.success,
        handle,
        count: result.count,
        error: result.error,
      });
    }
    
    // バッチ同期
    const result = await triggerManualSync(handles);
    
    return NextResponse.json({
      success: true,
      result,
    });
  } catch (error) {
    console.error('[Mirror Sync API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Sync failed' },
      { status: 500 }
    );
  }
}
