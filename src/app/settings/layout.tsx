import type { ReactNode } from "react";

import { MobileNav } from "@/components/layout/MobileNav";
import { Sidebar } from "@/components/layout/Sidebar";
import { SettingsMenu } from "@/components/settings/SettingsMenu";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <SettingsMenu />
      <main className="flex-1 min-w-0 min-h-screen">{children}</main>
      <MobileNav />
    </div>
  );
}
