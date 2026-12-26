import { NextResponse } from "next/server";

export const apiError = (error: string, status = 400, code?: string) =>
  NextResponse.json({ error, code }, { status });
