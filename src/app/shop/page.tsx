"use client";

import Link from "next/link";

import { MobileHeader } from "@/components/layout/MobileHeader";
import { MobileNav } from "@/components/layout/MobileNav";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { Sidebar } from "@/components/layout/Sidebar";
import { useI18n } from "@/lib/context/I18nContext";

import { ShopContent } from "./ShopContent";

export default function ShopPage() {
  const { t } = useI18n();
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] pb-16 md:pb-0">
        <MobileHeader title={t("shop.title")} />
        <header className="sticky top-0 z-10 hidden md:flex items-center gap-4 border-b border-border bg-background/80 backdrop-blur-md px-4 py-3">
          <h1 className="text-xl font-bold">{t("shop.title")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("shop.subtitle")}
            <Link href="/coins" className="font-bold text-primary hover:underline">
              {t("nav.aboutCoins")}
            </Link>
            ）
          </p>
        </header>
        <ShopContent />
      </main>
      <RightSidebar />
      <MobileNav />
    </div>
  );
}
