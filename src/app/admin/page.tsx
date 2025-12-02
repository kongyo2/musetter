"use client";

import { useState, useEffect } from "react";
import { Shield, Users, FileText, Flag, BarChart2, Loader2, RefreshCw, Coins, LogIn, Eye, EyeOff, RotateCcw, Megaphone, Trash2, Mail, Check, X, Settings, Bell, Search, AlertTriangle, History, Download, FolderOpen, TrendingUp, Activity, Server } from "lucide-react";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";
import { useToast } from "@/components/common/Toast";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { StatCard, ReportsTab, UsersTab, ActivityLogsTab, ExportTab, FilesTab, AnalyticsTab, ApiStatsTab, HealthTab } from "./components";

interface Stats { totalUsers: number; totalPosts: number; totalReports: number; pendingReports: number; activeUsers24h: number; }
interface Report { id: number; reporter_id: number; reporter_username: string; reported_user_id: number | null; reported_username: string | null; reported_post_id: number | null; reported_post_content: string | null; reason: string; description: string | null; status: string; created_at: string; }
interface UserForCoins { id: number; username: string; display_name: string; avatar_url: string | null; balance: number; }
interface Ad { id: number; user_id: number; username: string; display_name: string; content: string; status: string; created_at: string; }
interface Contact { id: number; email: string; category: string; subject: string; message: string; status: string; created_at: string; }
interface AdminPost { id: number; user_id: number; content: string; image_url: string | null; created_at: string; username: string; display_name: string; avatar_url: string | null; }
interface Announcement { id: number; title: string; content: string; type: string; is_active: number; created_at: string; }
interface SystemSettings { maintenance_mode: string; registration_enabled: string; max_post_length: string; announcement: string; announcement_type: string; }

export default function AdminPage() {
  const { success, error: showError } = useToast();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"overview" | "reports" | "users" | "coins" | "ads" | "contacts" | "posts" | "settings" | "announcements" | "logs" | "export" | "files" | "analytics" | "api-stats" | "health">("overview");
  const [stats, setStats] = useState<Stats | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  
  // 認証フォーム
  const [adminId, setAdminId] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  
  // コイン付与・没収
  const [coinUsers, setCoinUsers] = useState<UserForCoins[]>([]);
  const [coinSearch, setCoinSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<UserForCoins | null>(null);
  const [coinAmount, setCoinAmount] = useState("");
  const [coinReason, setCoinReason] = useState("");
  const [coinLoading, setCoinLoading] = useState(false);
  const [coinAction, setCoinAction] = useState<"grant" | "confiscate">("grant");
  const [resetLoading, setResetLoading] = useState(false);
  const [showResetDialog, setShowResetDialog] = useState(false);
  
  // 広告管理
  const [ads, setAds] = useState<Ad[]>([]);
  const [adsLoading, setAdsLoading] = useState(false);
  const [showDeleteAllAdsDialog, setShowDeleteAllAdsDialog] = useState(false);
  const [deleteAllAdsLoading, setDeleteAllAdsLoading] = useState(false);
  
  // お問い合わせ管理
  const [contacts, setContacts] = useState<Contact[]>([]);
  
  // 投稿管理
  const [adminPosts, setAdminPosts] = useState<AdminPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [postSearch, setPostSearch] = useState("");
  const [spamPattern, setSpamPattern] = useState("");
  
  // システム設定
  const [systemSettings, setSystemSettings] = useState<SystemSettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(false);
  
  // アナウンス
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementsLoading, setAnnouncementsLoading] = useState(false);
  const [newAnnouncement, setNewAnnouncement] = useState({ title: "", content: "", type: "info" });
  const [contactsLoading, setContactsLoading] = useState(false);

  // 認証トークンを取得
  const getAdminToken = () => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('adminToken');
  };

  // 認証チェック
  useEffect(() => {
    const token = getAdminToken();
    if (token) {
      setIsAuthenticated(true);
      fetchStats();
    }
    setLoading(false);
  }, []);

  // 管理者ログイン
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    
    try {
      // トークンを生成（Base64エンコード）
      const token = btoa(`${adminId}:${adminPassword}`);
      
      // 検証のためにAPIを呼び出し
      const res = await fetch('/api/admin/coins?search=test', {
        headers: { 'X-Admin-Token': token }
      });
      
      if (res.ok) {
        localStorage.setItem('adminToken', token);
        setIsAuthenticated(true);
        fetchStats();
        success('管理者としてログインしました');
      } else {
        showError('IDまたはパスワードが正しくありません');
      }
    } catch {
      showError('ログインに失敗しました');
    } finally {
      setAuthLoading(false);
    }
  };

  // ログアウト
  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    setIsAuthenticated(false);
    setAdminId("");
    setAdminPassword("");
  };

  const fetchStats = async () => {
    const token = getAdminToken();
    if (!token) return;
    try { 
      const res = await fetch("/api/admin/stats", {
        headers: { 'X-Admin-Token': token }
      }); 
      if (res.ok) setStats(await res.json()); 
    } catch { /* ignore */ }
  };

  const fetchReports = async () => {
    const token = getAdminToken();
    if (!token) return;
    setReportsLoading(true);
    try { 
      const res = await fetch("/api/admin/reports", {
        headers: { 'X-Admin-Token': token }
      }); 
      if (res.ok) setReports(await res.json()); 
    } catch { /* ignore */ } finally { setReportsLoading(false); }
  };

  useEffect(() => { if (activeTab === "reports" && isAuthenticated) fetchReports(); }, [activeTab, isAuthenticated]);

  // 広告一覧取得
  const fetchAds = async () => {
    const token = getAdminToken();
    if (!token) return;
    setAdsLoading(true);
    try {
      const res = await fetch("/api/admin/ads", {
        headers: { 'X-Admin-Token': token }
      });
      if (res.ok) setAds(await res.json());
    } catch { /* ignore */ } finally { setAdsLoading(false); }
  };

  useEffect(() => { if (activeTab === "ads" && isAuthenticated) fetchAds(); }, [activeTab, isAuthenticated]);

  // お問い合わせ一覧取得
  const fetchContacts = async () => {
    const token = getAdminToken();
    if (!token) return;
    setContactsLoading(true);
    try {
      const res = await fetch("/api/admin/contacts", {
        headers: { 'X-Admin-Token': token }
      });
      if (res.ok) setContacts(await res.json());
    } catch { /* ignore */ } finally { setContactsLoading(false); }
  };

  useEffect(() => { if (activeTab === "contacts" && isAuthenticated) fetchContacts(); }, [activeTab, isAuthenticated]);

  // お問い合わせステータス更新
  const handleContactAction = async (contactId: number, status: string) => {
    const token = getAdminToken();
    if (!token) return;
    try {
      const res = await fetch("/api/admin/contacts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Admin-Token": token },
        body: JSON.stringify({ id: contactId, status })
      });
      if (res.ok) {
        setContacts((prev) => prev.map((c) => c.id === contactId ? { ...c, status } : c));
        success(status === "resolved" ? "対応済みにしました" : "却下しました");
      } else {
        showError("処理に失敗しました");
      }
    } catch { showError("処理に失敗しました"); }
  };

  // お問い合わせ削除
  const handleDeleteContact = async (contactId: number) => {
    const token = getAdminToken();
    if (!token) return;
    if (!confirm('このお問い合わせを削除しますか？')) return;
    try {
      const res = await fetch(`/api/admin/contacts?id=${contactId}`, {
        method: 'DELETE',
        headers: { 'X-Admin-Token': token }
      });
      if (res.ok) {
        success('削除しました');
        setContacts((prev) => prev.filter((c) => c.id !== contactId));
      } else {
        showError('削除に失敗しました');
      }
    } catch { showError('削除に失敗しました'); }
  };

  // 投稿管理
  const fetchAdminPosts = async (search?: string) => {
    const token = getAdminToken();
    if (!token) return;
    setPostsLoading(true);
    try {
      const params = search ? `?search=${encodeURIComponent(search)}` : "";
      const res = await fetch(`/api/admin/posts${params}`, { headers: { 'X-Admin-Token': token } });
      if (res.ok) setAdminPosts(await res.json());
    } catch { /* ignore */ } finally { setPostsLoading(false); }
  };

  useEffect(() => { if (activeTab === "posts" && isAuthenticated) fetchAdminPosts(); }, [activeTab, isAuthenticated]);

  const handleDeletePost = async (postId: number) => {
    const token = getAdminToken();
    if (!token) return;
    if (!confirm('この投稿を削除しますか？')) return;
    try {
      const res = await fetch(`/api/admin/posts?id=${postId}`, { method: 'DELETE', headers: { 'X-Admin-Token': token } });
      if (res.ok) { success('投稿を削除しました'); setAdminPosts((prev) => prev.filter((p) => p.id !== postId)); }
      else showError('削除に失敗しました');
    } catch { showError('削除に失敗しました'); }
  };

  const handleDeleteSpam = async () => {
    const token = getAdminToken();
    if (!token || !spamPattern) return;
    if (!confirm(`"${spamPattern}"を含む投稿を全て削除しますか？`)) return;
    try {
      const res = await fetch(`/api/admin/posts?pattern=${encodeURIComponent(spamPattern)}`, { method: 'DELETE', headers: { 'X-Admin-Token': token } });
      if (res.ok) { const data = await res.json(); success(data.message); setSpamPattern(""); fetchAdminPosts(); }
      else showError('削除に失敗しました');
    } catch { showError('削除に失敗しました'); }
  };

  // システム設定
  const fetchSettings = async () => {
    const token = getAdminToken();
    if (!token) return;
    setSettingsLoading(true);
    try {
      const res = await fetch("/api/admin/settings", { headers: { 'X-Admin-Token': token } });
      if (res.ok) setSystemSettings(await res.json());
    } catch { /* ignore */ } finally { setSettingsLoading(false); }
  };

  useEffect(() => { if (activeTab === "settings" && isAuthenticated) fetchSettings(); }, [activeTab, isAuthenticated]);

  const handleSaveSettings = async () => {
    const token = getAdminToken();
    if (!token || !systemSettings) return;
    setSettingsLoading(true);
    try {
      const res = await fetch("/api/admin/settings", { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify(systemSettings) });
      if (res.ok) success('設定を保存しました');
      else showError('保存に失敗しました');
    } catch { showError('保存に失敗しました'); } finally { setSettingsLoading(false); }
  };

  // アナウンス
  const fetchAnnouncements = async () => {
    const token = getAdminToken();
    if (!token) return;
    setAnnouncementsLoading(true);
    try {
      const res = await fetch("/api/admin/announcements", { headers: { 'X-Admin-Token': token } });
      if (res.ok) setAnnouncements(await res.json());
    } catch { /* ignore */ } finally { setAnnouncementsLoading(false); }
  };

  useEffect(() => { if (activeTab === "announcements" && isAuthenticated) fetchAnnouncements(); }, [activeTab, isAuthenticated]);

  const handleCreateAnnouncement = async () => {
    const token = getAdminToken();
    if (!token || !newAnnouncement.title || !newAnnouncement.content) return;
    try {
      const res = await fetch("/api/admin/announcements", { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify(newAnnouncement) });
      if (res.ok) { success('アナウンスを作成しました'); setNewAnnouncement({ title: "", content: "", type: "info" }); fetchAnnouncements(); }
      else showError('作成に失敗しました');
    } catch { showError('作成に失敗しました'); }
  };

  const handleDeleteAnnouncement = async (id: number) => {
    const token = getAdminToken();
    if (!token) return;
    if (!confirm('このアナウンスを削除しますか？')) return;
    try {
      const res = await fetch(`/api/admin/announcements?id=${id}`, { method: 'DELETE', headers: { 'X-Admin-Token': token } });
      if (res.ok) { success('削除しました'); setAnnouncements((prev) => prev.filter((a) => a.id !== id)); }
      else showError('削除に失敗しました');
    } catch { showError('削除に失敗しました'); }
  };

  // 広告削除
  const handleDeleteAd = async (adId: number) => {
    const token = getAdminToken();
    if (!token) return;
    if (!confirm('この広告を削除しますか？')) return;
    
    try {
      const res = await fetch(`/api/admin/ads?id=${adId}`, {
        method: 'DELETE',
        headers: { 'X-Admin-Token': token }
      });
      if (res.ok) {
        success('広告を削除しました');
        fetchAds();
      } else {
        showError('削除に失敗しました');
      }
    } catch { showError('削除に失敗しました'); }
  };

  // 全広告削除
  const handleDeleteAllAds = async () => {
    const token = getAdminToken();
    if (!token) return;
    
    setDeleteAllAdsLoading(true);
    try {
      const res = await fetch('/api/admin/ads?deleteAll=true', {
        method: 'DELETE',
        headers: { 'X-Admin-Token': token }
      });
      if (res.ok) {
        const data = await res.json();
        success(data.message || '全広告を削除しました');
        setAds([]);
      } else {
        showError('削除に失敗しました');
      }
    } catch { showError('削除に失敗しました'); } finally {
      setDeleteAllAdsLoading(false);
      setShowDeleteAllAdsDialog(false);
    }
  };

  const handleReportAction = async (reportId: number, action: "resolve" | "dismiss") => {
    const token = getAdminToken();
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/reports/${reportId}`, { 
        method: "PATCH", 
        headers: { "Content-Type": "application/json", "X-Admin-Token": token }, 
        body: JSON.stringify({ action }) 
      });
      if (res.ok) { setReports((prev) => prev.map((r) => r.id === reportId ? { ...r, status: action === "resolve" ? "resolved" : "dismissed" } : r)); success(action === "resolve" ? "報告を解決しました" : "報告を却下しました"); }
      else { showError("処理に失敗しました"); }
    } catch { showError("処理に失敗しました"); }
  };

  // コイン付与用ユーザー検索
  const searchUsersForCoins = async () => {
    const token = getAdminToken();
    if (!token) return;
    
    setCoinLoading(true);
    try {
      const res = await fetch(`/api/admin/coins?search=${encodeURIComponent(coinSearch)}`, {
        headers: { 'X-Admin-Token': token }
      });
      if (res.ok) {
        setCoinUsers(await res.json());
      }
    } catch {
      showError('ユーザー検索に失敗しました');
    } finally {
      setCoinLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "coins" && isAuthenticated) {
      searchUsersForCoins();
    }
  }, [activeTab, isAuthenticated]);

  // コイン付与・没収実行
  const handleCoinAction = async () => {
    if (!selectedUser || !coinAmount) return;
    
    const token = getAdminToken();
    if (!token) return;
    
    const amount = parseInt(coinAmount);
    if (isNaN(amount) || amount <= 0) {
      showError('有効な金額を入力してください');
      return;
    }
    
    // 没収の場合は確認
    if (coinAction === "confiscate") {
      if (!confirm(`${selectedUser.display_name}から${amount}コインを没収しますか？`)) {
        return;
      }
    }
    
    setCoinLoading(true);
    try {
      const res = await fetch('/api/admin/coins', {
        method: coinAction === "grant" ? 'POST' : 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token,
        },
        body: JSON.stringify({
          userId: selectedUser.id,
          amount,
          reason: coinReason || (coinAction === "grant" ? '管理者からの付与' : '管理者による没収'),
        }),
      });
      
      if (res.ok) {
        const data = await res.json();
        success(data.message);
        setSelectedUser(null);
        setCoinAmount("");
        setCoinReason("");
        setCoinAction("grant");
        searchUsersForCoins();
      } else {
        const data = await res.json();
        showError(data.error || (coinAction === "grant" ? 'コイン付与に失敗しました' : 'コイン没収に失敗しました'));
      }
    } catch {
      showError(coinAction === "grant" ? 'コイン付与に失敗しました' : 'コイン没収に失敗しました');
    } finally {
      setCoinLoading(false);
    }
  };

  // 経済リセット
  const handleEconomyReset = async () => {
    const token = getAdminToken();
    if (!token) return;
    
    setResetLoading(true);
    try {
      const res = await fetch('/api/admin/coins', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token,
        },
        body: JSON.stringify({ resetAmount: 100 }),
      });
      
      if (res.ok) {
        const data = await res.json();
        success(data.message);
        searchUsersForCoins();
      } else {
        const data = await res.json();
        showError(data.error || '経済リセットに失敗しました');
      }
    } catch {
      showError('経済リセットに失敗しました');
    } finally {
      setResetLoading(false);
      setShowResetDialog(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  // 未認証の場合はログインフォームを表示
  if (!isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="w-full max-w-md p-8 bg-card rounded-xl border border-border shadow-lg">
          <div className="flex items-center justify-center gap-3 mb-6">
            <Shield className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-bold">管理者ログイン</h1>
          </div>
          
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">管理者ID</label>
              <input
                type="text"
                value={adminId}
                onChange={(e) => setAdminId(e.target.value)}
                className="w-full px-4 py-3 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="管理者IDを入力"
                required
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium mb-2">パスワード</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full px-4 py-3 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary pr-12"
                  placeholder="パスワードを入力"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>
            
            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {authLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <LogIn className="h-5 w-5" />}
              ログイン
            </button>
          </form>
          
          <p className="mt-4 text-center text-sm text-muted-foreground">
            この画面は管理者専用です
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen">
        <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-4">
              <Shield className="h-6 w-6 text-primary" />
              <h1 className="text-xl font-bold">管理者ダッシュボード</h1>
            </div>
            <button onClick={handleLogout} className="text-sm text-muted-foreground hover:text-foreground">
              ログアウト
            </button>
          </div>
          <div className="flex border-b border-border">
            {[
              { id: "overview", label: "概要", icon: BarChart2 },
              { id: "reports", label: "報告", icon: Flag },
              { id: "users", label: "ユーザー", icon: Users },
              { id: "posts", label: "投稿", icon: FileText },
              { id: "coins", label: "コイン", icon: Coins },
              { id: "ads", label: "広告", icon: Megaphone },
              { id: "contacts", label: "問合せ", icon: Mail },
              { id: "announcements", label: "告知", icon: Bell },
              { id: "logs", label: "ログ", icon: History },
              { id: "export", label: "出力", icon: Download },
              { id: "files", label: "ファイル", icon: FolderOpen },
              { id: "analytics", label: "分析", icon: TrendingUp },
              { id: "api-stats", label: "API", icon: Activity },
              { id: "health", label: "ヘルス", icon: Server },
              { id: "settings", label: "設定", icon: Settings },
            ].map((tab) => (
              <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id as typeof activeTab)} className="flex-1 py-3 text-center hover:bg-secondary/50 transition-colors relative flex items-center justify-center gap-2">
                <tab.icon className="h-4 w-4" /><span className={activeTab === tab.id ? "font-bold" : "text-muted-foreground"}>{tab.label}</span>
                {activeTab === tab.id && <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />}
              </button>
            ))}
          </div>
        </div>
        
        {activeTab === "overview" && (
          <div className="p-4">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <StatCard icon={<Users className="h-6 w-6" />} label="総ユーザー数" value={stats?.totalUsers || 0} color="text-blue-500" />
              <StatCard icon={<FileText className="h-6 w-6" />} label="総投稿数" value={stats?.totalPosts || 0} color="text-green-500" />
              <StatCard icon={<Flag className="h-6 w-6" />} label="未処理の報告" value={stats?.pendingReports || 0} color="text-red-500" />
              <StatCard icon={<FileText className="h-6 w-6" />} label="総報告数" value={stats?.totalReports || 0} color="text-orange-500" />
              <StatCard icon={<Users className="h-6 w-6" />} label="24時間アクティブ" value={stats?.activeUsers24h || 0} color="text-purple-500" />
            </div>
            <div className="mt-6">
              <h2 className="text-lg font-semibold mb-3">管理ツール</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Link href="/admin/mirror" className="flex items-center gap-3 p-4 bg-secondary/30 hover:bg-secondary/50 rounded-lg transition-colors">
                  <RefreshCw className="h-6 w-6 text-blue-400" />
                  <div>
                    <div className="font-medium">Twitter Mirror 管理</div>
                    <div className="text-sm text-muted-foreground">Xツイートの自動転載を管理</div>
                  </div>
                </Link>
                <button onClick={() => setActiveTab("coins")} className="flex items-center gap-3 p-4 bg-secondary/30 hover:bg-secondary/50 rounded-lg transition-colors text-left">
                  <Coins className="h-6 w-6 text-yellow-400" />
                  <div>
                    <div className="font-medium">ヒカマコイン付与</div>
                    <div className="text-sm text-muted-foreground">ユーザーにコインを付与</div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        )}
        
        {activeTab === "reports" && <ReportsTab reports={reports} loading={reportsLoading} onAction={handleReportAction} />}
        {activeTab === "users" && <UsersTab />}
        
        {activeTab === "ads" && (
          <div className="p-4">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Megaphone className="h-5 w-5 text-blue-400" />
                広告管理
              </h2>
              <button
                type="button"
                onClick={() => setShowDeleteAllAdsDialog(true)}
                disabled={deleteAllAdsLoading || ads.length === 0}
                className="flex items-center gap-2 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 disabled:opacity-50"
              >
                {deleteAllAdsLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                全広告削除
              </button>
            </div>
            
            {adsLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : ads.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                広告がありません
              </div>
            ) : (
              <div className="space-y-3">
                {ads.map((ad) => (
                  <div key={ad.id} className="p-4 bg-secondary/30 rounded-lg border border-border">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <span className={`px-2 py-0.5 text-xs rounded-full ${ad.status === 'active' ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'}`}>
                            {ad.status === 'active' ? '掲載中' : ad.status}
                          </span>
                          <span className="text-sm text-muted-foreground">@{ad.username}</span>
                          <span className="text-xs text-muted-foreground">{new Date(ad.created_at).toLocaleString('ja-JP')}</span>
                        </div>
                        <p className="text-foreground whitespace-pre-wrap">{ad.content}</p>
                      </div>
                      <button
                        onClick={() => handleDeleteAd(ad.id)}
                        className="ml-4 p-2 text-red-500 hover:bg-red-500/10 rounded-lg"
                        title="削除"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        
        {activeTab === "posts" && (
          <div className="p-4">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
              <FileText className="h-5 w-5 text-green-400" />
              投稿管理
            </h2>
            
            {/* スパム一括削除 */}
            <div className="mb-4 p-4 bg-red-500/10 border border-red-500/30 rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="h-5 w-5 text-red-500" />
                <span className="font-medium text-red-500">スパム一括削除</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={spamPattern}
                  onChange={(e) => setSpamPattern(e.target.value)}
                  placeholder="削除するキーワード（例: スパム文字列）"
                  className="flex-1 px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                <button
                  onClick={handleDeleteSpam}
                  disabled={!spamPattern}
                  className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 disabled:opacity-50"
                >
                  一括削除
                </button>
              </div>
            </div>
            
            {/* 投稿検索 */}
            <div className="mb-4 flex gap-2">
              <input
                type="text"
                value={postSearch}
                onChange={(e) => setPostSearch(e.target.value)}
                placeholder="投稿内容で検索..."
                className="flex-1 px-4 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
                onKeyDown={(e) => e.key === 'Enter' && fetchAdminPosts(postSearch)}
              />
              <button onClick={() => fetchAdminPosts(postSearch)} className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90" title="検索">
                <Search className="h-5 w-5" />
              </button>
            </div>
            
            {postsLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : adminPosts.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">投稿がありません</div>
            ) : (
              <div className="space-y-2">
                {adminPosts.map((post) => (
                  <div key={post.id} className="p-3 bg-secondary/30 rounded-lg border border-border">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2 mb-2">
                        <img src={post.avatar_url || '/default-avatar.png'} alt="" className="h-8 w-8 rounded-full" />
                        <span className="font-medium">{post.display_name}</span>
                        <span className="text-sm text-muted-foreground">@{post.username}</span>
                        <span className="text-xs text-muted-foreground">{new Date(post.created_at).toLocaleString('ja-JP')}</span>
                      </div>
                      <button onClick={() => handleDeletePost(post.id)} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded" title="削除">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="text-sm whitespace-pre-wrap line-clamp-3">{post.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        
        {activeTab === "announcements" && (
          <div className="p-4">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
              <Bell className="h-5 w-5 text-blue-400" />
              アナウンス管理
            </h2>
            
            {/* 新規作成 */}
            <div className="mb-4 p-4 bg-secondary/30 rounded-lg border border-border">
              <h3 className="font-medium mb-3">新規アナウンス作成</h3>
              <div className="space-y-3">
                <input
                  type="text"
                  value={newAnnouncement.title}
                  onChange={(e) => setNewAnnouncement({ ...newAnnouncement, title: e.target.value })}
                  placeholder="タイトル"
                  className="w-full px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <textarea
                  value={newAnnouncement.content}
                  onChange={(e) => setNewAnnouncement({ ...newAnnouncement, content: e.target.value })}
                  placeholder="内容"
                  rows={3}
                  className="w-full px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                />
                <div className="flex gap-2">
                  <select
                    value={newAnnouncement.type}
                    onChange={(e) => setNewAnnouncement({ ...newAnnouncement, type: e.target.value })}
                    className="px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
                    title="アナウンスタイプ"
                  >
                    <option value="info">お知らせ</option>
                    <option value="warning">警告</option>
                    <option value="success">成功</option>
                    <option value="error">エラー</option>
                  </select>
                  <button
                    onClick={handleCreateAnnouncement}
                    disabled={!newAnnouncement.title || !newAnnouncement.content}
                    className="flex-1 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50"
                  >
                    作成
                  </button>
                </div>
              </div>
            </div>
            
            {announcementsLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : announcements.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">アナウンスがありません</div>
            ) : (
              <div className="space-y-2">
                {announcements.map((ann) => (
                  <div key={ann.id} className={`p-3 rounded-lg border ${ann.is_active ? 'bg-green-500/10 border-green-500/30' : 'bg-secondary/30 border-border'}`}>
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`px-2 py-0.5 text-xs rounded-full ${ann.is_active ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'}`}>
                            {ann.is_active ? '有効' : '無効'}
                          </span>
                          <span className={`px-2 py-0.5 text-xs rounded-full ${
                            ann.type === 'warning' ? 'bg-yellow-500/20 text-yellow-400' :
                            ann.type === 'error' ? 'bg-red-500/20 text-red-400' :
                            ann.type === 'success' ? 'bg-green-500/20 text-green-400' :
                            'bg-blue-500/20 text-blue-400'
                          }`}>{ann.type}</span>
                        </div>
                        <div className="font-medium">{ann.title}</div>
                        <p className="text-sm text-muted-foreground">{ann.content}</p>
                      </div>
                      <button onClick={() => handleDeleteAnnouncement(ann.id)} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded" title="削除">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        
        {activeTab === "settings" && (
          <div className="p-4">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
              <Settings className="h-5 w-5 text-gray-400" />
              システム設定
            </h2>
            
            {settingsLoading || !systemSettings ? (
              <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-secondary/30 rounded-lg border border-border">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <div className="font-medium">メンテナンスモード</div>
                      <div className="text-sm text-muted-foreground">有効にするとユーザーはサイトにアクセスできなくなります</div>
                    </div>
                    <button
                      onClick={() => setSystemSettings({ ...systemSettings, maintenance_mode: systemSettings.maintenance_mode === "true" ? "false" : "true" })}
                      className={`w-12 h-6 rounded-full transition-colors ${systemSettings.maintenance_mode === "true" ? 'bg-red-500' : 'bg-gray-500'}`}
                      title="メンテナンスモード切替"
                    >
                      <div className={`w-5 h-5 bg-white rounded-full transition-transform ${systemSettings.maintenance_mode === "true" ? 'translate-x-6' : 'translate-x-0.5'}`} />
                    </button>
                  </div>
                </div>
                
                <div className="p-4 bg-secondary/30 rounded-lg border border-border">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <div className="font-medium">新規登録</div>
                      <div className="text-sm text-muted-foreground">無効にすると新規ユーザー登録ができなくなります</div>
                    </div>
                    <button
                      onClick={() => setSystemSettings({ ...systemSettings, registration_enabled: systemSettings.registration_enabled === "true" ? "false" : "true" })}
                      className={`w-12 h-6 rounded-full transition-colors ${systemSettings.registration_enabled === "true" ? 'bg-green-500' : 'bg-gray-500'}`}
                      title="新規登録切替"
                    >
                      <div className={`w-5 h-5 bg-white rounded-full transition-transform ${systemSettings.registration_enabled === "true" ? 'translate-x-6' : 'translate-x-0.5'}`} />
                    </button>
                  </div>
                </div>
                
                <div className="p-4 bg-secondary/30 rounded-lg border border-border">
                  <label className="font-medium mb-2 block" htmlFor="max-post-length">最大投稿文字数</label>
                  <input
                    id="max-post-length"
                    type="number"
                    value={systemSettings.max_post_length}
                    onChange={(e) => setSystemSettings({ ...systemSettings, max_post_length: e.target.value })}
                    className="w-full px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
                    min="1"
                    max="10000"
                  />
                </div>
                
                <button
                  onClick={handleSaveSettings}
                  disabled={settingsLoading}
                  className="w-full py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 disabled:opacity-50"
                >
                  {settingsLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto" /> : '設定を保存'}
                </button>
              </div>
            )}
          </div>
        )}
        
        {activeTab === "contacts" && (
          <div className="p-4">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
              <Mail className="h-5 w-5 text-blue-400" />
              お問い合わせ管理
            </h2>
            
            {contactsLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : contacts.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                お問い合わせがありません
              </div>
            ) : (
              <div className="space-y-3">
                {contacts.map((contact) => (
                  <div key={contact.id} className="p-4 bg-secondary/30 rounded-lg border border-border">
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 text-xs rounded-full ${
                          contact.status === 'resolved' ? 'bg-green-500/20 text-green-400' :
                          contact.status === 'dismissed' ? 'bg-gray-500/20 text-gray-400' :
                          'bg-yellow-500/20 text-yellow-400'
                        }`}>
                          {contact.status === 'resolved' ? '対応済み' : contact.status === 'dismissed' ? '却下' : '未対応'}
                        </span>
                        <span className={`px-2 py-0.5 text-xs rounded-full ${
                          contact.category === 'bug' ? 'bg-red-500/20 text-red-400' :
                          contact.category === 'feature' ? 'bg-blue-500/20 text-blue-400' :
                          contact.category === 'account' ? 'bg-purple-500/20 text-purple-400' :
                          contact.category === 'abuse' ? 'bg-orange-500/20 text-orange-400' :
                          'bg-gray-500/20 text-gray-400'
                        }`}>
                          {contact.category === 'bug' ? 'バグ報告' :
                           contact.category === 'feature' ? '機能要望' :
                           contact.category === 'account' ? 'アカウント' :
                           contact.category === 'abuse' ? '不正利用' : 'その他'}
                        </span>
                        <span className="text-xs text-muted-foreground">{new Date(contact.created_at).toLocaleString('ja-JP')}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        {contact.status === 'pending' && (
                          <>
                            <button
                              onClick={() => handleContactAction(contact.id, 'resolved')}
                              className="p-1.5 text-green-500 hover:bg-green-500/10 rounded"
                              title="対応済み"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => handleContactAction(contact.id, 'dismissed')}
                              className="p-1.5 text-gray-500 hover:bg-gray-500/10 rounded"
                              title="却下"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => handleDeleteContact(contact.id)}
                          className="p-1.5 text-red-500 hover:bg-red-500/10 rounded"
                          title="削除"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <div className="text-sm text-muted-foreground mb-1">{contact.email}</div>
                    <div className="font-medium mb-2">{contact.subject}</div>
                    <p className="text-sm text-foreground whitespace-pre-wrap bg-secondary/50 p-3 rounded">{contact.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        
        {activeTab === "coins" && (
          <div className="p-4">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Coins className="h-5 w-5 text-yellow-400" />
                ヒカマコイン管理
              </h2>
              <button
                type="button"
                onClick={() => setShowResetDialog(true)}
                disabled={resetLoading}
                className="flex items-center gap-2 px-4 py-2 bg-red-500/10 text-red-500 border border-red-500/30 rounded-lg hover:bg-red-500/20 disabled:opacity-50"
              >
                {resetLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                経済リセット
              </button>
            </div>
            
            {/* ユーザー検索 */}
            <div className="mb-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={coinSearch}
                  onChange={(e) => setCoinSearch(e.target.value)}
                  placeholder="ユーザー名で検索..."
                  className="flex-1 px-4 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
                  onKeyDown={(e) => e.key === 'Enter' && searchUsersForCoins()}
                />
                <button
                  onClick={searchUsersForCoins}
                  disabled={coinLoading}
                  className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50"
                >
                  検索
                </button>
              </div>
            </div>
            
            {/* 選択中のユーザー */}
            {selectedUser && (
              <div className={`mb-4 p-4 rounded-lg border ${coinAction === "confiscate" ? "bg-red-500/10 border-red-500/30" : "bg-primary/10 border-primary/30"}`}>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={selectedUser.avatar_url || '/default-avatar.png'}
                      alt={selectedUser.display_name}
                      className="h-10 w-10 rounded-full"
                    />
                    <div>
                      <div className="font-medium">{selectedUser.display_name}</div>
                      <div className="text-sm text-muted-foreground">@{selectedUser.username}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm text-muted-foreground">現在の残高</div>
                    <div className="font-bold text-yellow-500">{selectedUser.balance.toLocaleString()} コイン</div>
                  </div>
                </div>
                
                {/* 付与/没収切り替え */}
                <div className="flex gap-2 mb-3">
                  <button
                    onClick={() => setCoinAction("grant")}
                    className={`flex-1 py-2 rounded-lg font-medium transition-colors ${
                      coinAction === "grant" 
                        ? "bg-yellow-500 text-black" 
                        : "bg-secondary text-muted-foreground hover:bg-secondary/80"
                    }`}
                  >
                    付与
                  </button>
                  <button
                    onClick={() => setCoinAction("confiscate")}
                    className={`flex-1 py-2 rounded-lg font-medium transition-colors ${
                      coinAction === "confiscate" 
                        ? "bg-red-500 text-white" 
                        : "bg-secondary text-muted-foreground hover:bg-secondary/80"
                    }`}
                  >
                    没収
                  </button>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      {coinAction === "grant" ? "付与額" : "没収額"}
                    </label>
                    <input
                      type="number"
                      value={coinAmount}
                      onChange={(e) => setCoinAmount(e.target.value)}
                      placeholder={coinAction === "grant" ? "例: 1000" : `最大: ${selectedUser.balance}`}
                      min="1"
                      max={coinAction === "grant" ? 1000000 : selectedUser.balance}
                      className="w-full px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">理由（任意）</label>
                    <input
                      type="text"
                      value={coinReason}
                      onChange={(e) => setCoinReason(e.target.value)}
                      placeholder={coinAction === "grant" ? "例: イベント報酬" : "例: 規約違反"}
                      className="w-full px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                </div>
                
                <div className="flex gap-2 mt-3">
                  <button
                    onClick={handleCoinAction}
                    disabled={coinLoading || !coinAmount}
                    className={`flex-1 py-2 rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2 ${
                      coinAction === "grant"
                        ? "bg-yellow-500 text-black hover:bg-yellow-400"
                        : "bg-red-500 text-white hover:bg-red-400"
                    }`}
                  >
                    {coinLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Coins className="h-4 w-4" />}
                    {coinAction === "grant" ? "コインを付与" : "コインを没収"}
                  </button>
                  <button
                    onClick={() => { setSelectedUser(null); setCoinAction("grant"); }}
                    className="px-4 py-2 bg-secondary rounded-lg hover:bg-secondary/80"
                  >
                    キャンセル
                  </button>
                </div>
              </div>
            )}
            
            {/* ユーザー一覧 */}
            <div className="space-y-2">
              {coinLoading && !selectedUser ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : coinUsers.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  ユーザーが見つかりません
                </div>
              ) : (
                coinUsers.map((user) => (
                  <button
                    key={user.id}
                    onClick={() => setSelectedUser(user)}
                    className={`w-full flex items-center justify-between p-3 rounded-lg transition-colors ${
                      selectedUser?.id === user.id ? 'bg-primary/20' : 'bg-secondary/30 hover:bg-secondary/50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={user.avatar_url || '/default-avatar.png'}
                        alt={user.display_name}
                        className="h-10 w-10 rounded-full"
                      />
                      <div className="text-left">
                        <div className="font-medium">{user.display_name}</div>
                        <div className="text-sm text-muted-foreground">@{user.username}</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-yellow-500">{user.balance.toLocaleString()}</div>
                      <div className="text-xs text-muted-foreground">コイン</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
        {activeTab === "logs" && <ActivityLogsTab />}
        {activeTab === "export" && <ExportTab />}
        {activeTab === "files" && <FilesTab />}
        {activeTab === "analytics" && <AnalyticsTab />}
        {activeTab === "api-stats" && <ApiStatsTab />}
        {activeTab === "health" && <HealthTab />}
      </main>
      
      <ConfirmDialog
        isOpen={showResetDialog}
        onClose={() => setShowResetDialog(false)}
        onConfirm={handleEconomyReset}
        title="経済リセット"
        message="全ユーザーの残高を100コインにリセットします。トランザクション履歴も削除されます。この操作は取り消せません。"
        confirmText="リセット実行"
        cancelText="キャンセル"
        variant="danger"
        isLoading={resetLoading}
      />
      
      <ConfirmDialog
        isOpen={showDeleteAllAdsDialog}
        onClose={() => setShowDeleteAllAdsDialog(false)}
        onConfirm={handleDeleteAllAds}
        title="全広告削除"
        message="全ての広告を削除します。この操作は取り消せません。荒らし対策として使用してください。"
        confirmText="全削除実行"
        cancelText="キャンセル"
        variant="danger"
        isLoading={deleteAllAdsLoading}
      />
    </div>
  );
}
