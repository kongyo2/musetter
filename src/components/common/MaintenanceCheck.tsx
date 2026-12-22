"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

const EXCLUDED_PATHS = ["/maintenance", "/admin", "/api"];

export default function MaintenanceCheck({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (EXCLUDED_PATHS.some(p => pathname.startsWith(p))) return;

    let cancelled = false;

    const checkMaintenance = async () => {
      try {
        const res = await fetch("/api/maintenance", { cache: "no-store" });
        const data = await res.json();

        if (!cancelled && data?.maintenance) {
          router.replace("/maintenance");
        }
      } catch {
      }
    };

    checkMaintenance();

    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  return <>{children}</>;
}
