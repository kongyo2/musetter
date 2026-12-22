import { NextResponse } from "next/server";

import { api } from "@/lib/route";
import { trends } from "@/lib/trends";

export const GET = api("Get trends error:", (_, __, q) =>
  NextResponse.json(trends(q), {
    headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
  }),
);
