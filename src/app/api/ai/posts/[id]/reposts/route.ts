import { people } from "../reactions";

export const GET = people("retweets", true, (u, latest) =>
  latest
    ? ""
    : `CASE WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ${u} AND f.following_id = u.id) THEN 0 ELSE 1 END, `,
);
