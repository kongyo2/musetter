"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function MeRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    fetch("/api/ai/session")
      .then(async (r) => {
        if (!r.ok) { router.replace("/login"); return; }
        const data = await r.json();
        router.replace(`/${data.user.username}`);
      })
      .catch(() => router.replace("/login"));
  }, [router]);
  return null;
}
