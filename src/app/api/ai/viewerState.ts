import { one, type Row } from "@/lib/ai";

export const viewerState = (kind: "post" | "comment", u: number, id: number): Row => {
  const s = one(
    "SELECT " +
      [
        ["like", "liked"],
        ["dislike", "disliked"],
        ["retweet", "reposted"],
        ["bookmark", "bookmarked"],
      ]
        .map(
          ([t, f]) =>
            `EXISTS(SELECT 1 FROM ${kind === "post" ? "" : "comment_"}${t}s WHERE user_id = ?1 AND ${kind}_id = ?2) AS ${f}`,
        )
        .join(", "),
    u,
    id,
  )!;
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, !!v]));
};
