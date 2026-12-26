import { fail, status, toggle, toggles } from "@/lib/ai";
import { safeDecodeURIComponent } from "@/lib/utils/decode";

const parse = (s: string) => {
  const t = safeDecodeURIComponent(s).replace(/^#/, "").trim().toLowerCase();
  return /^[\p{L}\p{N}_]{1,100}$/u.test(t) ? t : fail("ハッシュタグが不正です");
};
export const GET = status(
  "hashtag_follows WHERE user_id = ? AND hashtag",
  "hashtag",
  "following",
  parse,
);
export const { POST, DELETE } = toggles(
  (u, hashtag, following) => ({
    hashtag,
    following,
    changed: toggle("hashtag_follows", "hashtag", u, hashtag, following),
  }),
  parse,
);
