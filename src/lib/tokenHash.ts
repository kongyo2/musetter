import { createHash } from "node:crypto";

export const hashOpaqueToken = (token: string) =>
  "sha256:" + createHash("sha256").update(token).digest("hex");
