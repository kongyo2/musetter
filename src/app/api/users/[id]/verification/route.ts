import { api, one } from "@/lib/open";

import { idOf } from "../profile";

export const GET = api("Get verification status error:", (_, p) => {
  const v = one(
    "SELECT verification_type, verified_at, expires_at FROM user_verifications WHERE user_id = ? AND (expires_at IS NULL OR datetime(expires_at) > datetime('now'))",
    idOf(p),
  );
  return v
    ? {
        isVerified: true,
        verificationType: v.verification_type,
        verifiedAt: v.verified_at,
        expiresAt: v.expires_at,
      }
    : { isVerified: false, verificationType: null };
});
