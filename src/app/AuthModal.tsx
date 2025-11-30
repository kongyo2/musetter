"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/context/AuthContext";

interface AuthModalProps {
  isLogin: boolean;
  onClose: () => void;
  onToggleMode: () => void;
}

export function AuthModal({ isLogin, onClose, onToggleMode }: AuthModalProps) {
  const router = useRouter();
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [contact, setContact] = useState("");
  const [birthMonth, setBirthMonth] = useState("");
  const [birthDay, setBirthDay] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleClose = () => {
    setUsername("");
    setPassword("");
    setConfirmPassword("");
    setDisplayName("");
    setHandle("");
    setContact("");
    setBirthMonth("");
    setBirthDay("");
    setBirthYear("");
    setError("");
    setSuccess("");
    onClose();
    router.push("/");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      if (isLogin) {
        const email = username.includes("@") ? username : `${username}@sikotter.local`;
        const response = await fetch("/api/auth/signin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });

        const result = await response.json().catch(() => ({ error: "サーバーからの応答が不正です" }));

        if (!response.ok || result.error) {
          const errorMsg = (result.error || "ログインに失敗しました").toLowerCase();
          if (errorMsg.includes("email not confirmed") || errorMsg.includes("email_not_confirmed")) {
            setError("メールアドレスが確認されていません。登録時に送信された確認メールをご確認ください。");
          } else if (errorMsg.includes("invalid") || errorMsg.includes("credentials")) {
            setError("メールアドレスまたはパスワードが正しくありません");
          } else {
            setError(`ログインに失敗しました: ${result.error}`);
          }
        } else if (result.data?.user) {
          const { user, accessToken } = result.data;
          login(user.id, user.username, user.display_name, accessToken);
          router.push("/home");
        }
      } else {
        if (password.length < 8) {
          setError("パスワードは8文字以上である必要があります");
          setIsLoading(false);
          return;
        }
        if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
          setError("パスワードには英字と数字を含める必要があります");
          setIsLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setError("パスワードが一致しません");
          setIsLoading(false);
          return;
        }

        const birthDate = birthYear && birthMonth && birthDay
          ? `${birthYear}-${birthMonth.padStart(2, "0")}-${birthDay.padStart(2, "0")}`
          : null;

        // 招待コードを取得
        const inviteCode = sessionStorage.getItem("inviteCode");

        const response = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: contact, password, username: handle, displayName, birthDate, inviteCode }),
        });

        // 招待コードを使用したらクリア
        if (inviteCode) {
          sessionStorage.removeItem("inviteCode");
        }

        const result = await response.json().catch(() => ({ error: "サーバーからの応答が不正です" }));

        if (!response.ok || result.error) {
          if (result.error?.includes("already registered")) {
            setError("このメールアドレスは既に登録されています");
          } else {
            setError(result.error || "アカウント作成に失敗しました");
          }
        } else if (result.data?.user) {
          setSuccess(result.message || "アカウントを作成しました。確認メールをご確認ください。");
          setTimeout(() => {
            onToggleMode();
            setSuccess("");
          }, 3000);
        }
      }
    } catch (err) {
      setError("エラーが発生しました");
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-2 md:p-4">
      <div className="bg-black border border-gray-700 rounded-2xl w-full max-w-xl max-h-[95vh] overflow-y-auto relative" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-3 md:p-4 border-b border-gray-700 sticky top-0 bg-black z-10">
          <button type="button" onClick={handleClose} className="text-white hover:bg-gray-800 rounded-full p-2" aria-label="閉じる">
            <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
          <img src="/logo.png" alt="Logo" className="h-6 md:h-8 w-auto" />
          <div className="w-9" />
        </div>

        <div className="p-4 md:p-8">
          <h3 className="text-xl md:text-3xl font-bold text-white mb-4 md:mb-8">
            {isLogin ? "Sikotterにログイン" : "アカウントを作成"}
          </h3>

          {isLogin ? (
            <LoginForm
              username={username}
              setUsername={setUsername}
              password={password}
              setPassword={setPassword}
              error={error}
              success={success}
              isLoading={isLoading}
              onSubmit={handleSubmit}
              onToggleMode={onToggleMode}
            />
          ) : (
            <SignupForm
              displayName={displayName}
              setDisplayName={setDisplayName}
              handle={handle}
              setHandle={setHandle}
              contact={contact}
              setContact={setContact}
              password={password}
              setPassword={setPassword}
              confirmPassword={confirmPassword}
              setConfirmPassword={setConfirmPassword}
              birthMonth={birthMonth}
              setBirthMonth={setBirthMonth}
              birthDay={birthDay}
              setBirthDay={setBirthDay}
              birthYear={birthYear}
              setBirthYear={setBirthYear}
              error={error}
              success={success}
              isLoading={isLoading}
              onSubmit={handleSubmit}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function LoginForm({
  username, setUsername, password, setPassword, error, success, isLoading, onSubmit, onToggleMode,
}: {
  username: string; setUsername: (v: string) => void;
  password: string; setPassword: (v: string) => void;
  error: string; success: string; isLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onToggleMode: () => void;
}) {
  const handleOAuthLogin = (provider: string) => {
    window.location.href = `/api/auth/oauth/${provider}`;
  };

  return (
    <>
      {/* OAuth ボタン */}
      <div className="space-y-2 md:space-y-3 mb-4 md:mb-6">
        <button
          type="button"
          onClick={() => handleOAuthLogin("google")}
          className="w-full flex items-center justify-center gap-2 md:gap-3 rounded-full bg-white px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-black hover:bg-gray-200"
        >
          <svg className="h-4 w-4 md:h-5 md:w-5" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          Googleでログイン
        </button>
        <button
          type="button"
          onClick={() => handleOAuthLogin("discord")}
          className="w-full flex items-center justify-center gap-2 md:gap-3 rounded-full bg-[#5865F2] px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-white hover:bg-[#4752C4]"
        >
          <svg className="h-4 w-4 md:h-5 md:w-5" fill="currentColor" viewBox="0 0 24 24">
            <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
          </svg>
          Discordでログイン
        </button>
        <button
          type="button"
          onClick={() => handleOAuthLogin("twitter")}
          className="w-full flex items-center justify-center gap-2 md:gap-3 rounded-full bg-black border border-gray-700 px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-white hover:bg-gray-900"
        >
          <svg className="h-4 w-4 md:h-5 md:w-5" fill="currentColor" viewBox="0 0 24 24">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
          Xでログイン
        </button>
      </div>

      <div className="flex items-center gap-4 mb-4 md:mb-6">
        <div className="flex-1 h-px bg-gray-700" />
        <span className="text-gray-500 text-sm">または</span>
        <div className="flex-1 h-px bg-gray-700" />
      </div>

      <form onSubmit={onSubmit} className="space-y-3 md:space-y-5">
        <input
          type="text"
          placeholder="メールアドレス/ユーザー名"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none"
          required
        />
        <input
          type="password"
          placeholder="パスワード"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none"
          required
        />
        {error && <p className="text-red-500 text-sm">{error}</p>}
        {success && <p className="text-green-500 text-sm">{success}</p>}
        <button type="submit" disabled={isLoading} className="w-full rounded-full bg-white px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-black hover:bg-gray-200 disabled:opacity-50">
          {isLoading ? "処理中..." : "ログイン"}
        </button>
        <Link href="/i/flow/reset-password" className="block w-full rounded-full border border-gray-700 px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-white hover:bg-white/10 text-center">
          パスワードを忘れた場合はこちら
        </Link>
      </form>
      <p className="text-gray-500 text-sm text-center mt-4 md:mt-8">
        アカウントをお持ちでない場合は
        <button type="button" onClick={onToggleMode} className="text-blue-400 hover:underline ml-1">登録</button>
      </p>
    </>
  );
}

function SignupForm({
  displayName, setDisplayName, handle, setHandle, contact, setContact,
  password, setPassword, confirmPassword, setConfirmPassword,
  birthMonth, setBirthMonth, birthDay, setBirthDay, birthYear, setBirthYear,
  error, success, isLoading, onSubmit,
}: {
  displayName: string; setDisplayName: (v: string) => void;
  handle: string; setHandle: (v: string) => void;
  contact: string; setContact: (v: string) => void;
  password: string; setPassword: (v: string) => void;
  confirmPassword: string; setConfirmPassword: (v: string) => void;
  birthMonth: string; setBirthMonth: (v: string) => void;
  birthDay: string; setBirthDay: (v: string) => void;
  birthYear: string; setBirthYear: (v: string) => void;
  error: string; success: string; isLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-3 md:space-y-5">
      <input type="text" placeholder="名前" value={displayName} onChange={(e) => setDisplayName(e.target.value)}
        className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none" required />
      <div className="flex items-center rounded border border-gray-700 bg-transparent focus-within:border-primary">
        <span className="pl-4 text-gray-500">@</span>
        <input type="text" placeholder="username" value={handle} onChange={(e) => setHandle(e.target.value)}
          className="flex-1 bg-transparent px-2 py-2.5 md:py-3 text-white placeholder:text-gray-500 outline-none" required pattern="[a-zA-Z0-9_]{1,20}" minLength={1} maxLength={20} title="ユーザー名は1〜20文字の英数字とアンダースコアのみ" />
      </div>
      <input type="email" placeholder="メールアドレス" value={contact} onChange={(e) => setContact(e.target.value)}
        className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none" required />
      <input type="password" placeholder="パスワード" value={password} onChange={(e) => setPassword(e.target.value)}
        className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none" required minLength={6} />
      <input type="password" placeholder="パスワード（確認）" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
        className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none" required minLength={6} />
      <BirthDateSelector
        birthMonth={birthMonth} setBirthMonth={setBirthMonth}
        birthDay={birthDay} setBirthDay={setBirthDay}
        birthYear={birthYear} setBirthYear={setBirthYear}
      />
      {error && <p className="text-red-500 text-sm">{error}</p>}
      {success && <p className="text-green-500 text-sm">{success}</p>}
      <button type="submit" disabled={isLoading} className="w-full rounded-full bg-white px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-black hover:bg-gray-200 disabled:opacity-50">
        {isLoading ? "処理中..." : "次へ"}
      </button>
    </form>
  );
}

function BirthDateSelector({
  birthMonth, setBirthMonth, birthDay, setBirthDay, birthYear, setBirthYear,
}: {
  birthMonth: string; setBirthMonth: (v: string) => void;
  birthDay: string; setBirthDay: (v: string) => void;
  birthYear: string; setBirthYear: (v: string) => void;
}) {
  return (
    <div>
      <label className="text-white font-bold text-sm block mb-1 md:mb-2">生年月日（任意）</label>
      <p className="text-gray-500 text-xs mb-2 md:mb-3">この情報は公開されません。</p>
      <div className="grid grid-cols-3 gap-2 md:gap-3">
        <select value={birthMonth} onChange={(e) => setBirthMonth(e.target.value)}
          className="rounded border border-gray-700 bg-transparent px-2 md:px-4 py-2.5 md:py-3 text-sm md:text-base text-white focus:border-primary focus:outline-none" aria-label="月">
          <option value="">月</option>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m} className="bg-black">{m}月</option>)}
        </select>
        <select value={birthDay} onChange={(e) => setBirthDay(e.target.value)}
          className="rounded border border-gray-700 bg-transparent px-2 md:px-4 py-2.5 md:py-3 text-sm md:text-base text-white focus:border-primary focus:outline-none" aria-label="日">
          <option value="">日</option>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d} className="bg-black">{d}日</option>)}
        </select>
        <select value={birthYear} onChange={(e) => setBirthYear(e.target.value)}
          className="rounded border border-gray-700 bg-transparent px-2 md:px-4 py-2.5 md:py-3 text-sm md:text-base text-white focus:border-primary focus:outline-none" aria-label="年">
          <option value="">年</option>
          {Array.from({ length: 100 }, (_, i) => new Date().getFullYear() - i).map((y) => <option key={y} value={y} className="bg-black">{y}年</option>)}
        </select>
      </div>
    </div>
  );
}
