import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { isMaintenanceMode } from "@/lib/settings";

export const GET = async () => {
  await getDb();
  return NextResponse.json({ maintenance: isMaintenanceMode() });
};
