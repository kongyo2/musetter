import { NextRequest, NextResponse } from "next/server";

import { GET as publicStats } from "@/app/api/stats/route";
import { requireAi, isAiAuth } from "@/lib/aiAuth";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const res = await publicStats();
  const data = await res.json();
  return NextResponse.json(data);
}
