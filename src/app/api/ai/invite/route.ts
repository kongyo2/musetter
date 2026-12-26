import { ai, need, read, str } from "@/lib/ai";
import { applyInviteBonus, inviteInfo } from "@/lib/models/invite";

export const GET = read(60, (u) => inviteInfo(u));

export const POST = ai("invite", 5, (u, b) => {
  const code = str(b.invite_code);
  need(code, "invite_code が必要です");
  return { applied: true, bonus: applyInviteBonus(code, u) };
});
