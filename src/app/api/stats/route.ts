import { NextResponse } from "next/server";

import { api } from "@/lib/route";
import { stats } from "@/lib/stats";

export const GET = api("Get stats error:", () =>
  NextResponse.json(stats(), {
    headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=120" },
  }),
);
