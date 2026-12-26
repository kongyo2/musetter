import { reaction } from "../reactions";

export const { GET, POST, DELETE } = reaction(
  "retweet",
  "reposted",
  "この投稿はリポストできません",
  "retweets_count",
);
