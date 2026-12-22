"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

export default function MaintenanceCheck({ children }: { children: ReactNode }) {
  const pathname = usePathname(),
    router = useRouter();
  useEffect(() => {
    if (/^\/(maintenance|admin|api)/.test(pathname)) return;
    let live = true;
    fetch("/api/maintenance", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (live && d?.maintenance) router.replace("/maintenance");
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [pathname, router]);
  return children;
}
