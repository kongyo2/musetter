import { createHash } from "node:crypto";

export function hashOpaqueToken(token: string): string {
  return "sha256:" + createHash("sha256").update(token, "utf8").digest("hex");
}
