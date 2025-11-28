// Next.js Instrumentation
// サーバー起動時に実行される処理

export async function register() {
  // サーバーサイドでのみ実行
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    console.log('[Instrumentation] Starting server-side initialization...');
    
    // 動的インポートでサーバーサイドモジュールを読み込む
    const { startMirrorSync } = await import('@/lib/scraper/auto-sync');
    
    // Mirror同期を開始（環境変数で制御可能）
    if (process.env.ENABLE_MIRROR_SYNC !== 'false') {
      startMirrorSync();
    }
  }
}
