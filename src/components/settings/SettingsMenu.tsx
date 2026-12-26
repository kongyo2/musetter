"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { useI18n } from "@/lib/context/I18nContext";

export const MENU = [
  ["account", "/settings"],
  ["privacySafety", "/settings/privacy"],
  ["notifications", "/settings/notifications"],
  ["scheduled", "/settings/scheduled"],
  ["drafts", "/settings/drafts"],
  ["analytics", "/settings/analytics"],
] as const;
export const menuRow = (href: string, label: string, c: string, on: boolean) => (
  <Link
    key={href}
    href={href}
    className={
      "flex items-center justify-between px-4 py-3 hover:bg-secondary/50 transition-colors " +
      (on ? c : "")
    }
  >
    <span className={on ? "font-bold" : ""}>{label}</span>
    <ChevronRight className="h-5 w-5 text-muted-foreground" />
  </Link>
);

export function SettingsMenu() {
  const { t } = useI18n(),
    path = usePathname(),
    [text, setText] = useState(""),
    q = text.trim(),
    at = MENU.find(([, href], i) => i && path.startsWith(href))?.[1] ?? "/settings",
    hits = MENU.filter(([k]) => t(`settings.${k}`).includes(q));
  return (
    <div className="hidden md:flex w-[350px] lg:w-[450px] border-r border-border flex-col h-screen sticky top-0">
      <div className="bg-background z-10">
        <h1 className="px-4 py-3 text-xl font-bold">{t("settings.title")}</h1>
        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("settings.searchSettings")}
              className="w-full rounded-full bg-secondary py-2.5 pl-10 pr-4 text-sm outline-none border border-transparent focus:bg-background focus:border-primary"
            />
          </div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto">
        {hits.length ? (
          hits.map(([k, href]) =>
            menuRow(
              href,
              t(`settings.${k}`),
              "bg-secondary/30 border-r-2 border-primary",
              href === at,
            ),
          )
        ) : (
          <p className="px-4 py-6 text-sm text-muted-foreground">{t("settings.noResults")}</p>
        )}
      </nav>
    </div>
  );
}
