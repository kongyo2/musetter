"use client";

import { useState, useEffect } from "react";
import { ChevronRight, Key, Smartphone, Shield, History, Loader2, Copy, Check, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useToast } from "@/components/common/Toast";

export default function SecurityPage() {
  const { success, error: showError } = useToast();
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showSetup2FA, setShowSetup2FA] = useState(false);
  const [showDisable2FA, setShowDisable2FA] = useState(false);
  const [setupData, setSetupData] = useState<{
    secret: string;
    otpAuthUri: string;
    backupCodes: string[];
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showBackupCodes, setShowBackupCodes] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copiedSecret, setCopiedSecret] = useState(false);

  useEffect(() => {
    const fetch2FAStatus = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/users/${userId}`);
        if (res.ok) {
          const user = await res.json();
          setTwoFactorEnabled(user.totp_enabled === 1);
        }
      } catch (e) {
        console.error("Failed to fetch 2FA status:", e);
      } finally {
        setLoading(false);
      }
    };
    fetch2FAStatus();
  }, []);

  const getAuthHeaders = () => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const accessToken = localStorage.getItem("accessToken");
    const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
    if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
    return headers;
  };

  const handleStart2FASetup = async () => {
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/2fa/setup", {
        method: "POST",
        headers: getAuthHeaders(),
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        setSetupData(data);
        setShowSetup2FA(true);
      } else {
        const data = await res.json();
        showError(data.error || "セットアップに失敗しました");
      }
    } catch {
      showError("セットアップに失敗しました");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerify2FA = async () => {
    if (verifyCode.length !== 6) {
      showError("6桁のコードを入力してください");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/2fa/verify", {
        method: "POST",
        headers: getAuthHeaders(),
        credentials: "include",
        body: JSON.stringify({ code: verifyCode }),
      });
      if (res.ok) {
        const data = await res.json();
        setTwoFactorEnabled(true);
        setBackupCodes(data.backupCodes);
        setShowBackupCodes(true);
        setShowSetup2FA(false);
        setSetupData(null);
        setVerifyCode("");
        success("2要素認証が有効になりました");
      } else {
        const data = await res.json();
        showError(data.error || "検証に失敗しました");
      }
    } catch {
      showError("検証に失敗しました");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDisable2FA = async () => {
    if (!disablePassword) {
      showError("パスワードを入力してください");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/2fa/disable", {
        method: "POST",
        headers: getAuthHeaders(),
        credentials: "include",
        body: JSON.stringify({ password: disablePassword, code: disableCode || undefined }),
      });
      if (res.ok) {
        setTwoFactorEnabled(false);
        setShowDisable2FA(false);
        setDisablePassword("");
        setDisableCode("");
        success("2要素認証が無効になりました");
      } else {
        const data = await res.json();
        showError(data.error || "無効化に失敗しました");
      }
    } catch {
      showError("無効化に失敗しました");
    } finally {
      setIsSubmitting(false);
    }
  };

  const copySecret = async () => {
    if (setupData?.secret) {
      await navigator.clipboard.writeText(setupData.secret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 border-r border-border max-w-[550px] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          <Link href="/settings" className="md:hidden p-1 rounded-full hover:bg-secondary/50">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h2 className="text-xl font-bold">セキュリティとアカウントアクセス</h2>
        </div>
        <p className="px-4 pb-3 text-sm text-muted-foreground">
          アカウントのセキュリティを管理し、アカウントへのアクセスを確認します。
        </p>
      </div>

      <div className="flex flex-col">
        {/* パスワード */}
        <Link
          href="/settings/account/password"
          className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
        >
          <Key className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-medium">パスワード</p>
            <p className="text-sm text-muted-foreground">パスワードを変更します。</p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
        </Link>

        {/* 2要素認証 */}
        <div className="flex items-center gap-4 px-4 py-4 border-b border-border">
          <Smartphone className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-medium">2要素認証</p>
            <p className="text-sm text-muted-foreground">
              {twoFactorEnabled ? "有効" : "アカウントのセキュリティを強化します"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (twoFactorEnabled) {
                setShowDisable2FA(true);
              } else {
                handleStart2FASetup();
              }
            }}
            disabled={isSubmitting}
            className={`relative w-12 h-6 rounded-full transition-colors ${
              twoFactorEnabled ? "bg-primary" : "bg-muted"
            } ${isSubmitting ? "opacity-50" : ""}`}
            aria-label="2要素認証を切り替え"
          >
            <span
              className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                twoFactorEnabled ? "left-7" : "left-1"
              }`}
            />
          </button>
        </div>

        {/* セキュリティキー（未実装） */}
        <div className="flex items-center gap-4 px-4 py-4 opacity-50 cursor-not-allowed">
          <Shield className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-medium">セキュリティキー</p>
            <p className="text-sm text-muted-foreground">物理的なセキュリティキーを使用してログインします。</p>
            <span className="text-xs text-primary">近日公開</span>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
        </div>

        {/* ログイン履歴 */}
        <Link
          href="/settings/security/login-history"
          className="flex items-center gap-4 px-4 py-4 hover:bg-secondary/50 transition-colors"
        >
          <History className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-medium">ログイン履歴</p>
            <p className="text-sm text-muted-foreground">アカウントへのログイン履歴を確認します。</p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
        </Link>
      </div>

      {/* 2FAセットアップモーダル */}
      {showSetup2FA && setupData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background rounded-2xl w-full max-w-md mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-xl font-bold mb-4">2要素認証を設定</h3>
            
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                認証アプリ（Google Authenticator、Authyなど）で以下のQRコードをスキャンするか、シークレットキーを手動で入力してください。
              </p>

              {/* QRコード */}
              <div className="flex justify-center p-4 bg-white rounded-lg">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(setupData.otpAuthUri)}`}
                  alt="2FA QRコード"
                  className="w-48 h-48"
                />
              </div>

              {/* シークレットキー */}
              <div className="bg-secondary/50 rounded-lg p-3">
                <p className="text-xs text-muted-foreground mb-1">シークレットキー（手動入力用）</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-sm font-mono break-all">{setupData.secret}</code>
                  <button
                    type="button"
                    onClick={copySecret}
                    className="p-2 rounded hover:bg-secondary"
                    aria-label="コピー"
                  >
                    {copiedSecret ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* 確認コード入力 */}
              <div>
                <label className="block text-sm font-medium mb-1">
                  認証アプリに表示されている6桁のコードを入力
                </label>
                <input
                  type="text"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  className="w-full rounded-lg border border-border px-4 py-3 text-center text-2xl font-mono tracking-widest outline-none focus:border-primary"
                  maxLength={6}
                />
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => {
                  setShowSetup2FA(false);
                  setSetupData(null);
                  setVerifyCode("");
                }}
                className="flex-1 py-2 rounded-full border border-border hover:bg-secondary/50 font-bold"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={handleVerify2FA}
                disabled={verifyCode.length !== 6 || isSubmitting}
                className="flex-1 py-2 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50"
              >
                {isSubmitting ? "確認中..." : "有効にする"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* バックアップコード表示モーダル */}
      {showBackupCodes && backupCodes.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background rounded-2xl w-full max-w-md mx-4 p-6">
            <h3 className="text-xl font-bold mb-4">バックアップコード</h3>
            <p className="text-sm text-muted-foreground mb-4">
              これらのコードは、認証アプリにアクセスできない場合に使用できます。安全な場所に保存してください。各コードは1回のみ使用できます。
            </p>
            <div className="grid grid-cols-2 gap-2 bg-secondary/50 rounded-lg p-4">
              {backupCodes.map((code, i) => (
                <code key={i} className="text-sm font-mono text-center py-1">{code}</code>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(backupCodes.join("\n"));
                success("バックアップコードをコピーしました");
              }}
              className="w-full mt-4 py-2 rounded-full border border-border hover:bg-secondary/50 font-bold"
            >
              すべてコピー
            </button>
            <button
              type="button"
              onClick={() => setShowBackupCodes(false)}
              className="w-full mt-2 py-2 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90"
            >
              完了
            </button>
          </div>
        </div>
      )}

      {/* 2FA無効化モーダル */}
      {showDisable2FA && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background rounded-2xl w-full max-w-md mx-4 p-6">
            <h3 className="text-xl font-bold mb-4">2要素認証を無効にする</h3>
            <p className="text-sm text-muted-foreground mb-4">
              2要素認証を無効にすると、アカウントのセキュリティが低下します。続行するにはパスワードを入力してください。
            </p>
            <div className="space-y-4">
              <div>
                <label htmlFor="disable-password" className="block text-sm font-medium mb-1">パスワード</label>
                <input
                  id="disable-password"
                  type="password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  placeholder="パスワードを入力"
                  className="w-full rounded-lg border border-border px-4 py-2 outline-none focus:border-primary"
                />
              </div>
              <div>
                <label htmlFor="disable-code" className="block text-sm font-medium mb-1">認証コード（任意）</label>
                <input
                  id="disable-code"
                  type="text"
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  className="w-full rounded-lg border border-border px-4 py-2 outline-none focus:border-primary"
                  maxLength={6}
                />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => {
                  setShowDisable2FA(false);
                  setDisablePassword("");
                  setDisableCode("");
                }}
                className="flex-1 py-2 rounded-full border border-border hover:bg-secondary/50 font-bold"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={handleDisable2FA}
                disabled={!disablePassword || isSubmitting}
                className="flex-1 py-2 rounded-full bg-destructive text-white font-bold hover:bg-destructive/90 disabled:opacity-50"
              >
                {isSubmitting ? "処理中..." : "無効にする"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
