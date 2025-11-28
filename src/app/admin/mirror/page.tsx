'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

interface MirrorAccount {
  id: number;
  twitter_handle: string;
  twitter_name: string;
  twitter_profile_image: string;
  sikotter_user_id: number;
  last_tweet_id: string | null;
  last_synced_at: string | null;
  is_active: boolean;
}

interface SyncState {
  isRunning: boolean;
  lastSyncTime: string | null;
  syncCount: number;
  errorCount: number;
}

export default function MirrorAdminPage() {
  const [accounts, setAccounts] = useState<MirrorAccount[]>([]);
  const [syncState, setSyncState] = useState<SyncState | null>(null);
  const [newHandle, setNewHandle] = useState('');
  const [bulkHandles, setBulkHandles] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    fetchAccounts();
    fetchSyncState();
    const interval = setInterval(fetchSyncState, 10000);
    return () => clearInterval(interval);
  }, []);

  const fetchAccounts = async () => {
    try {
      const res = await fetch('/api/mirror/accounts');
      const data = await res.json();
      if (data.success) {
        setAccounts(data.accounts);
      }
    } catch (error) {
      console.error('Failed to fetch accounts:', error);
    }
  };

  const fetchSyncState = async () => {
    try {
      const res = await fetch('/api/mirror/sync');
      const data = await res.json();
      if (data.success) {
        setSyncState(data.state);
      }
    } catch (error) {
      console.error('Failed to fetch sync state:', error);
    }
  };

  const triggerSync = async (handle?: string) => {
    setLoading(true);
    setMessage('');
    try {
      const res = await fetch('/api/mirror/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(handle ? { handle } : {}),
      });
      const data = await res.json();
      if (data.success) {
        setMessage(handle 
          ? `@${handle}: ${data.count}件のツイートを同期しました`
          : `同期完了: ${data.result.success}/${data.result.total} 成功`
        );
        fetchAccounts();
        fetchSyncState();
      } else {
        setMessage(`エラー: ${data.error}`);
      }
    } catch (error) {
      setMessage('同期に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const addHandle = async () => {
    if (!newHandle.trim()) return;
    setLoading(true);
    try {
      const res = await fetch('/api/mirror/handles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: newHandle }),
      });
      const data = await res.json();
      if (data.success) {
        setMessage(`@${data.handle} を追加しました`);
        setNewHandle('');
      } else {
        setMessage(`エラー: ${data.error}`);
      }
    } catch (error) {
      setMessage('追加に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const importHandles = async () => {
    if (!bulkHandles.trim()) return;
    setLoading(true);
    try {
      const handles = bulkHandles.split('\n').map(h => h.trim()).filter(Boolean);
      const res = await fetch('/api/mirror/handles', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handles }),
      });
      const data = await res.json();
      if (data.success) {
        setMessage(`${data.added}件追加、${data.skipped}件スキップ`);
        setBulkHandles('');
      } else {
        setMessage(`エラー: ${data.error}`);
      }
    } catch (error) {
      setMessage('インポートに失敗しました');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">Twitter Mirror 管理</h1>
          <Link href="/admin" className="text-blue-400 hover:underline">
            管理画面に戻る
          </Link>
        </div>

        {/* 同期状態 */}
        <div className="bg-gray-900 rounded-lg p-4 mb-6">
          <h2 className="text-lg font-semibold mb-3">同期状態</h2>
          {syncState ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <div className="text-gray-400 text-sm">ステータス</div>
                <div className={syncState.isRunning ? 'text-yellow-400' : 'text-green-400'}>
                  {syncState.isRunning ? '同期中...' : '待機中'}
                </div>
              </div>
              <div>
                <div className="text-gray-400 text-sm">最終同期</div>
                <div>{syncState.lastSyncTime 
                  ? new Date(syncState.lastSyncTime).toLocaleString('ja-JP')
                  : '未実行'}</div>
              </div>
              <div>
                <div className="text-gray-400 text-sm">同期回数</div>
                <div>{syncState.syncCount}</div>
              </div>
              <div>
                <div className="text-gray-400 text-sm">エラー数</div>
                <div className={syncState.errorCount > 0 ? 'text-red-400' : ''}>
                  {syncState.errorCount}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-gray-400">読み込み中...</div>
          )}
          <div className="flex gap-2 mt-4">
            <button
              onClick={() => triggerSync()}
              disabled={loading || syncState?.isRunning}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 rounded-lg"
            >
              {loading ? '処理中...' : '手動同期を実行'}
            </button>
            <button
              onClick={async () => {
                setLoading(true);
                try {
                  const res = await fetch('/api/mirror/start', { method: 'POST' });
                  const data = await res.json();
                  setMessage(data.success ? '自動同期を開始しました（5分間隔）' : `エラー: ${data.error}`);
                  fetchSyncState();
                } catch { setMessage('自動同期の開始に失敗しました'); }
                finally { setLoading(false); }
              }}
              disabled={loading}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 rounded-lg"
            >
              自動同期を開始
            </button>
            <button
              onClick={async () => {
                setLoading(true);
                try {
                  const res = await fetch('/api/mirror/start', { method: 'DELETE' });
                  const data = await res.json();
                  setMessage(data.success ? '自動同期を停止しました' : `エラー: ${data.error}`);
                  fetchSyncState();
                } catch { setMessage('自動同期の停止に失敗しました'); }
                finally { setLoading(false); }
              }}
              disabled={loading}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-gray-600 rounded-lg"
            >
              自動同期を停止
            </button>
            <button
              onClick={async () => {
                setLoading(true);
                try {
                  const res = await fetch('/api/mirror/fix-avatars', { method: 'POST' });
                  const data = await res.json();
                  setMessage(data.success ? `アバターを修正しました` : `エラー: ${data.error}`);
                  fetchAccounts();
                } catch { setMessage('アバター修正に失敗しました'); }
                finally { setLoading(false); }
              }}
              disabled={loading}
              className="px-4 py-2 bg-yellow-600 hover:bg-yellow-700 disabled:bg-gray-600 rounded-lg"
            >
              アバター修正
            </button>
          </div>
        </div>

        {/* メッセージ */}
        {message && (
          <div className="bg-gray-800 rounded-lg p-3 mb-6 text-center">
            {message}
          </div>
        )}

        {/* ハンドル追加 */}
        <div className="bg-gray-900 rounded-lg p-4 mb-6">
          <h2 className="text-lg font-semibold mb-3">ハンドル追加</h2>
          <div className="flex gap-2 mb-4">
            <input
              type="text"
              value={newHandle}
              onChange={(e) => setNewHandle(e.target.value)}
              placeholder="@username"
              className="flex-1 px-3 py-2 bg-gray-800 rounded-lg border border-gray-700"
            />
            <button
              onClick={addHandle}
              disabled={loading}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 rounded-lg"
            >
              追加
            </button>
          </div>
          
          <div className="mt-4">
            <div className="text-sm text-gray-400 mb-2">一括インポート（1行1ハンドル）</div>
            <textarea
              value={bulkHandles}
              onChange={(e) => setBulkHandles(e.target.value)}
              placeholder={"username1\nusername2\nusername3"}
              className="w-full h-32 px-3 py-2 bg-gray-800 rounded-lg border border-gray-700"
            />
            <button
              onClick={importHandles}
              disabled={loading}
              className="mt-2 px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 rounded-lg"
            >
              一括インポート
            </button>
          </div>
        </div>

        {/* ミラーアカウント一覧 */}
        <div className="bg-gray-900 rounded-lg p-4">
          <h2 className="text-lg font-semibold mb-3">
            ミラーアカウント一覧 ({accounts.length}件)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-left text-gray-400 border-b border-gray-700">
                  <th className="pb-2">アカウント</th>
                  <th className="pb-2">Sikotter ID</th>
                  <th className="pb-2">最終同期</th>
                  <th className="pb-2">転載</th>
                  <th className="pb-2">操作</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => (
                  <tr key={account.id} className="border-b border-gray-800">
                    <td className="py-3">
                      <div className="flex items-center gap-2">
                        <img
                          src={account.twitter_profile_image || '/default-avatar.png'}
                          alt=""
                          className="w-8 h-8 rounded-full"
                        />
                        <div>
                          <div className="font-medium">{account.twitter_name}</div>
                          <div className="text-sm text-gray-400">@{account.twitter_handle}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3">
                      <Link 
                        href={`/x_${account.twitter_handle}`}
                        className="text-blue-400 hover:underline"
                      >
                        x_{account.twitter_handle}
                      </Link>
                    </td>
                    <td className="py-3 text-sm text-gray-400">
                      {account.last_synced_at 
                        ? new Date(account.last_synced_at).toLocaleString('ja-JP')
                        : '未同期'}
                    </td>
                    <td className="py-3">
                      <button
                        onClick={async () => {
                          try {
                            const res = await fetch('/api/mirror/accounts', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ id: account.id, is_active: !account.is_active }),
                            });
                            if (res.ok) {
                              setAccounts(accounts.map(a => 
                                a.id === account.id ? { ...a, is_active: !a.is_active } : a
                              ));
                              setMessage(`@${account.twitter_handle} の転載を${account.is_active ? '停止' : '再開'}しました`);
                            }
                          } catch { setMessage('更新に失敗しました'); }
                        }}
                        className={`px-3 py-1 text-sm rounded ${
                          account.is_active 
                            ? 'bg-green-600 hover:bg-green-700' 
                            : 'bg-gray-600 hover:bg-gray-700'
                        }`}
                      >
                        {account.is_active ? 'ON' : 'OFF'}
                      </button>
                    </td>
                    <td className="py-3">
                      <button
                        onClick={() => triggerSync(account.twitter_handle)}
                        disabled={loading || !account.is_active}
                        className="px-3 py-1 text-sm bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 rounded"
                      >
                        同期
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {accounts.length === 0 && (
              <div className="text-center text-gray-400 py-8">
                ミラーアカウントがありません
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
