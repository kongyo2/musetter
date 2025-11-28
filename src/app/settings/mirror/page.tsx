"use client";

import { Sidebar } from "@/components/layout/Sidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function MirrorSettingsPage() {
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen">
        <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border px-4 py-3">
          <div className="flex items-center gap-4">
            <Link href="/settings" className="p-2 hover:bg-secondary rounded-full">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="font-bold text-xl">ミラー設定</h1>
          </div>
        </div>
        <div className="p-4">
          <p className="text-muted-foreground">ミラー設定は管理者ページから行えます。</p>
          <Link href="/admin/mirror" className="text-primary hover:underline mt-2 inline-block">
            管理者ページへ
          </Link>
        </div>
      </main>
      <MobileNav />
    </div>
  );
}
