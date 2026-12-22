import type { NextRequest } from "next/server";

export const authClientIp = ({ headers: h }: NextRequest) =>
  h.get("cf-connecting-ip")?.trim() ||
  h
    .get("x-forwarded-for")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .pop() ||
  h.get("x-real-ip") ||
  "unknown";
