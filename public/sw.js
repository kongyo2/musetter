/**
 * Sikotter Service Worker
 * オフライン対応とプッシュ通知
 */

const CACHE_NAME = 'sikotter-v2';
const STATIC_ASSETS = [
  '/',
  '/home',
  '/explore',
  '/notifications',
  '/messages',
  '/default-avatar.png',
  '/logo.png',
];

// インストール時にキャッシュ
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

// アクティベート時に古いキャッシュを削除
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

// フェッチ時のキャッシュ戦略
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 外部オリジンのリクエストはスキップ（CORS問題を回避）
  if (url.origin !== self.location.origin) {
    return;
  }

  // POST/PUT/DELETE/PATCHリクエストはService Workerを通さない（キャッシュ不可）
  if (request.method !== 'GET') {
    return;
  }

  // APIリクエストはネットワーク優先（GETのみ）
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // GETリクエストのみキャッシュ
          if (response.status === 200) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseClone);
            });
          }
          return response;
        })
        .catch(async () => {
          const cachedResponse = await caches.match(request);
          if (cachedResponse) {
            return cachedResponse;
          }
          // キャッシュがない場合はエラーレスポンスを返す
          return new Response(JSON.stringify({ error: 'オフラインです' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' }
          });
        })
    );
    return;
  }

  // 静的アセットはキャッシュ優先
  if (
    url.pathname.match(/\.(js|css|png|jpg|jpeg|gif|svg|ico|woff|woff2)$/) ||
    STATIC_ASSETS.includes(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then(async (cachedResponse) => {
        if (cachedResponse) {
          // バックグラウンドで更新
          fetch(request).then((response) => {
            if (response.status === 200) {
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, response);
              });
            }
          }).catch(() => {}); // エラーは無視
          return cachedResponse;
        }
        try {
          const response = await fetch(request);
          if (response.status === 200) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseClone);
            });
          }
          return response;
        } catch {
          // オフラインでキャッシュもない場合
          return new Response('', { status: 503 });
        }
      })
    );
    return;
  }

  // 注: POST/PUT/DELETE/PATCHは上で早期リターン済み

  // その他はネットワーク優先、失敗時はキャッシュ
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseClone);
          });
        }
        return response;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) {
          return cachedResponse;
        }
        // オフラインページを返す
        const offlinePage = await caches.match('/');
        if (offlinePage) {
          return offlinePage;
        }
        // 何もない場合はエラーレスポンス
        return new Response('オフラインです', { status: 503 });
      })
  );
});

// プッシュ通知の受信
self.addEventListener('push', (event) => {
  if (!event.data) return;

  const data = event.data.json();
  const options = {
    body: data.body || '',
    icon: '/logo.png',
    badge: '/logo.png',
    vibrate: [100, 50, 100],
    data: {
      url: data.url || '/',
    },
    actions: data.actions || [],
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'Sikotter', options)
  );
});

// 通知クリック時の処理
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const url = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // 既存のウィンドウがあればフォーカス
      for (const client of clientList) {
        if (client.url === url && 'focus' in client) {
          return client.focus();
        }
      }
      // なければ新しいウィンドウを開く
      if (clients.openWindow) {
        return clients.openWindow(url);
      }
    })
  );
});

// バックグラウンド同期
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-posts') {
    event.waitUntil(syncPosts());
  }
});

async function syncPosts() {
  // オフライン時に保存された投稿を同期
  const cache = await caches.open(CACHE_NAME);
  const pendingPosts = await cache.match('/pending-posts');
  
  if (pendingPosts) {
    const posts = await pendingPosts.json();
    
    // CSRFトークンをCookieから取得
    const getCsrfToken = () => {
      const cookies = self.registration?.scope ? document.cookie : '';
      const match = cookies.match(/csrfToken=([^;]+)/);
      return match ? match[1] : null;
    };
    
    for (const post of posts) {
      try {
        const csrfToken = getCsrfToken();
        const headers = { 'Content-Type': 'application/json' };
        
        // CSRFトークンがある場合のみ送信
        if (csrfToken) {
          headers['X-CSRF-Token'] = csrfToken;
        }
        
        // 認証トークンも必要なため、クライアント側で再送信を促す
        // Service Workerからは直接認証ヘッダーを取得できないため、
        // 同期はクライアントがオンラインに戻った時に行う
        await fetch('/api/posts', {
          method: 'POST',
          headers,
          credentials: 'include', // Cookieを含める
          body: JSON.stringify(post),
        });
      } catch (e) {
        console.error('Failed to sync post:', e);
        // 失敗した投稿は保持して後で再試行
        return;
      }
    }
    await cache.delete('/pending-posts');
  }
}
