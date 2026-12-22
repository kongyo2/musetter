"use client";

import { Sidebar } from "@/components/layout/Sidebar";
import { SettingsMenu } from "@/components/settings/SettingsMenu";
import { MobileNav } from "@/components/layout/MobileNav";

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <SettingsMenu />
      <main className="flex-1 min-w-0 min-h-screen">{children}</main>
      <MobileNav />
    </div>
  );
}
