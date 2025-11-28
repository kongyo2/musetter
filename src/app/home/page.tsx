"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Feed } from "@/components/feed/Feed";
import { useAuth } from "@/lib/context/AuthContext";
import { Suspense } from "react";

function HomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading, refreshUser } = useAuth();

  useEffect(() => {
    // OAuthコールバック後の処理
    const oauthSuccess = searchParams.get("oauth_success");
    if (oauthSuccess === "true") {
      // OAuthトークンを取得してlocalStorageに保存
      fetch("/api/auth/oauth/token", { credentials: "include" })
        .then((res) => res.json())
        .then((data) => {
          if (data.userId && data.username) {
            localStorage.setItem("userId", String(data.userId));
            localStorage.setItem("username", data.username);
            localStorage.setItem("displayName", data.displayName || data.username);
            if (data.accessToken) {
              localStorage.setItem("accessToken", data.accessToken);
            }
            refreshUser();
            // URLからクエリパラメータを削除
            router.replace("/home");
          }
        })
        .catch(console.error);
    }
  }, [searchParams, refreshUser, router]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        router.push("/");
      }
    }
  }, [isLoading, isAuthenticated, router]);

  return <Feed />;
}

export default function Home() {
  return (
    <Suspense fallback={<div className="flex-1 bg-black" />}>
      <HomeContent />
    </Suspense>
  );
}
