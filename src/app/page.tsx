"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthModal } from "./AuthModal";

function AuthPageContent() {
  const [isLogin, setIsLogin] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const userId = localStorage.getItem("userId");
    if (userId) {
      router.push("/home");
      return;
    }

    const modal = searchParams.get("modal");
    const verified = searchParams.get("verified");
    const verifyError = searchParams.get("verify_error");
    const refCode = searchParams.get("ref");

    // 招待コードを保存
    if (refCode) {
      sessionStorage.setItem("inviteCode", refCode.toUpperCase());
      // 新規登録モーダルを開く
      setIsLogin(false);
      setShowModal(true);
    }

    // メール認証成功
    if (verified === "true") {
      setVerifyMessage({ type: "success", text: "メールアドレスの確認が完了しました。ログインしてください。" });
      setIsLogin(true);
      setShowModal(true);
    }
    // メール認証エラー
    else if (verifyError) {
      const errorMessages: Record<string, string> = {
        missing_token: "確認トークンが見つかりません。",
        invalid_token: "無効な確認リンクです。",
        expired_token: "確認リンクの有効期限が切れているか、既に使用されています。再度登録してください。",
        server_error: "サーバーエラーが発生しました。しばらく待ってから再試行してください。",
      };
      setVerifyMessage({ type: "error", text: errorMessages[verifyError] || "確認処理中にエラーが発生しました。" });
      setIsLogin(true);
      setShowModal(true);
    }
    else if (modal === "login") {
      setIsLogin(true);
      setShowModal(true);
    } else if (modal === "signup") {
      setIsLogin(false);
      setShowModal(true);
    }
  }, [router, searchParams]);

  const openModal = (login: boolean) => {
    setIsLogin(login);
    setShowModal(true);
    // URLを更新するがページ遷移はしない
    window.history.pushState({}, "", login ? "/?modal=login" : "/?modal=signup");
  };

  return (
    <div className="flex flex-col md:flex-row min-h-screen bg-black">
      <div className="flex md:flex-1 items-center justify-center py-8 md:py-0">
        <img src="/logo.png" alt="Sikotter Logo" className="h-32 md:h-80 w-auto" />
      </div>

      <div className="flex md:flex-1 items-center justify-center px-6 md:px-8 pb-8 md:pb-0">
        <div className="w-full max-w-md space-y-6 md:space-y-12">
          <div>
            <h1 className="text-3xl md:text-6xl font-bold text-white mb-4 md:mb-12">ヒカマニの話題が、ここに。</h1>
            <h2 className="text-xl md:text-3xl font-bold text-white">今すぐ参加しましょう。</h2>
          </div>

          <div className="space-y-4">
            <OAuthButton icon={<GoogleIcon />} label="Google で登録" provider="google" />
            <OAuthButton icon={<DiscordIcon />} label="Discordのアカウントで登録" provider="discord" />
            <OAuthButton icon={<XIcon />} label="Xのアカウントで登録" provider="twitter" />

            <Divider />

            <button
              type="button"
              onClick={() => openModal(false)}
              className="w-full rounded-full bg-white px-4 py-2.5 font-bold text-black hover:bg-gray-200"
            >
              アカウントを作成
            </button>

            <p className="text-xs text-gray-500">
              アカウントを登録することにより、
              <a href="/terms" className="text-blue-400 hover:text-blue-300 hover:underline">利用規約</a>と
              <a href="/privacy" className="text-blue-400 hover:text-blue-300 hover:underline">プライバシーポリシー</a>
              （<a href="/cookies" className="text-blue-400 hover:text-blue-300 hover:underline">Cookieの使用を含む</a>）に同意したとみなされます。
            </p>
          </div>

          <div className="space-y-3 md:space-y-5">
            <p className="text-white font-bold text-base md:text-lg">アカウントをお持ちの場合</p>
            <button
              type="button"
              onClick={() => openModal(true)}
              className="w-full rounded-full border border-gray-700 px-4 py-2.5 font-bold text-white hover:bg-white/10"
            >
              ログイン
            </button>
          </div>

          {/* メール認証メッセージ */}
          {verifyMessage && (
            <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-lg shadow-lg ${
              verifyMessage.type === "success" ? "bg-green-600" : "bg-red-600"
            } text-white font-medium`}>
              {verifyMessage.text}
              <button
                type="button"
                onClick={() => setVerifyMessage(null)}
                className="ml-4 hover:opacity-80"
              >
                ✕
              </button>
            </div>
          )}

          {showModal && (
            <AuthModal
              isLogin={isLogin}
              onClose={() => {
                setShowModal(false);
                setVerifyMessage(null);
              }}
              onToggleMode={() => setIsLogin(!isLogin)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function OAuthButton({ icon, label, provider }: { icon: React.ReactNode; label: string; provider?: string }) {
  const handleClick = () => {
    if (provider) {
      window.location.href = `/api/auth/oauth/${provider}?action=login`;
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={!provider}
      className="w-full rounded-full bg-white px-4 py-2.5 font-bold text-black hover:bg-gray-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {icon}
      {label}
    </button>
  );
}

function Divider() {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 border-t border-gray-700" />
      <span className="text-white">または</span>
      <div className="flex-1 border-t border-gray-700" />
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

function DiscordIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="#5865F2">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515a.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0a12.64 12.64 0 0 0-.617-1.25a.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057a19.9 19.9 0 0 0 5.993 3.03a.078.078 0 0 0 .084-.028a14.09 14.09 0 0 0 1.226-1.994a.076.076 0 0 0-.041-.106a13.107 13.107 0 0 1-1.872-.892a.077.077 0 0 1-.008-.128a10.2 10.2 0 0 0 .372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127a12.299 12.299 0 0 1-1.873.892a.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028a19.839 19.839 0 0 0 6.002-3.03a.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.956-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.955-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen bg-black" />}>
      <AuthPageContent />
    </Suspense>
  );
}
