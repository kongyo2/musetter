import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { getMaxPostLength } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const GET = async () => {
  await getDb();
  return NextResponse.json(
    { maxPostLength: getMaxPostLength() },
    { headers: { "Cache-Control": "no-store" } },
  );
};
