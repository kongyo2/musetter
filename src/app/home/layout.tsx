import type { ReactNode } from "react";

import { Shell } from "@/components/Shell";
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <Shell nav main="flex-1 min-w-0 border-r border-border min-h-screen pb-14 md:pb-0">
      {children}
    </Shell>
  );
}
