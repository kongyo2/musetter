"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

const EXCLUDED_PATHS = ["/maintenance", "/admin", "/api"];

export default function MaintenanceCheck({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const checkMaintenance = async () => {
      // 除外パスはチェックしない
      if (EXCLUDED_PATHS.some(p => pathname.startsWith(p))) {
        setChecked(true);
        return;
      }

      try {
        const res = await fetch("/api/maintenance");
        const data = await res.json();
        
        if (data.maintenance) {
          router.replace("/maintenance");
        } else {
          setChecked(true);
        }
      } catch {
        setChecked(true);
      }
    };

    checkMaintenance();
  }, [pathname, router]);

  // メンテナンスページと管理画面は常に表示
  if (EXCLUDED_PATHS.some(p => pathname.startsWith(p))) {
    return <>{children}</>;
  }

  if (!checked) {
    return null;
  }

  return <>{children}</>;
}
