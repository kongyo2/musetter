// グローバルな投稿作成ロック
// ミラー投稿と通常投稿の両方で使用して、ID競合を防止
// Mutex方式でレースコンディションを完全に防止

interface LockEntry {
  promise: Promise<void>;
  resolve: () => void;
}

// 待機キュー
const lockQueue: LockEntry[] = [];
let isLocked = false;

/**
 * 投稿作成のグローバルロックを取得
 * このロックはミラー投稿と通常投稿の両方で共有される
 * @returns ロック解放関数
 */
export async function acquirePostCreationLock(): Promise<() => void> {
  // ロックが取得されている場合は待機キューに追加
  if (isLocked) {
    let resolveWait: () => void;
    const waitPromise = new Promise<void>((resolve) => {
      resolveWait = resolve;
    });
    lockQueue.push({ promise: waitPromise, resolve: resolveWait! });
    await waitPromise;
  }
  
  // ロックを取得
  isLocked = true;
  
  // ロック解放関数を返す
  return () => {
    // 待機キューに次の処理があれば起動
    const next = lockQueue.shift();
    if (next) {
      // 次の処理を起動（ロックは維持したまま）
      next.resolve();
    } else {
      // 待機キューが空ならロックを解放
      isLocked = false;
    }
  };
}
