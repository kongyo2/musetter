import { createHash } from "node:crypto";

const HASH_PREFIX = "sha256:";

export function hashSessionToken(token: string): string {
  return HASH_PREFIX + createHash("sha256").update(token, "utf8").digest("hex");
}

