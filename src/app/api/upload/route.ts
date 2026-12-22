import { NextRequest, NextResponse } from "next/server";

import { requireCSRF, verifyAccessToken } from "@/lib/middleware/auth";
import { handleUpload } from "@/lib/uploadCore";

export async function POST(request: NextRequest) {
  const csrfError = requireCSRF(request);
  if (csrfError) return csrfError;
  const authUser = await verifyAccessToken(request);
  if (!authUser) return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
  return handleUpload(request, authUser.userId);
}
