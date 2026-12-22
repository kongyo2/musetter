import { reactions } from "../reactions";

export const { GET, POST, DELETE } = reactions(
  "dislike",
  "disliked",
  "Dislike",
  "Undislike",
  "Get dislike status",
);
