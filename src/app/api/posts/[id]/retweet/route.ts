import { reactions } from "../reactions";

export const { GET, POST, DELETE } = reactions(
  "retweet",
  "retweeted",
  "Retweet",
  "Unretweet",
  "Get retweet status",
);
